import { fileURLToPath } from 'node:url';

import { Miniflare } from 'miniflare';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { unstable_splitSqlQuery } from 'wrangler';

import initialMigration from '../migrations/0001_initial.sql?raw';
import requestIntegrityMigration from '../migrations/0002_request_integrity.sql?raw';
import recordingMigration from '../migrations/0003_conversation_recording.sql?raw';
import archiveMigration from '../migrations/0004_archive_queries.sql?raw';
import sessionArchiveMigration from '../migrations/0005_session_archive_queries.sql?raw';
import providerMigration from '../migrations/0006_conversation_provider.sql?raw';
import {
  FISICAMENTE_INSTRUCTIONS,
  FISICAMENTE_INSTRUCTIONS_V2_1,
} from '../src/configuration/fisicamente';
import {
  ConversationService,
  type AIProvider,
  type Conversation,
} from '../src/conversation';
import { handleRequest, type Env } from '../src/index';
import { D1ConversationRepository } from '../src/persistence';

let database: D1Database;
let miniflare: Miniflare;
let now: Date;
let repository: D1ConversationRepository;

describe('D1ConversationRepository', () => {
  beforeEach(async () => {
    miniflare = new Miniflare({
      workers: [
        {
          config: {
            compatibilityDate: '2026-12-11',
            env: {
              DB: { name: 'test-database', type: 'd1' },
              LEGACY_DB: { name: 'legacy-test-database', type: 'd1' },
            },
            manifest: {
              mainModule: 'index.js',
              modules: {
                'index.js': {
                  contents:
                    'export default { fetch() { return new Response(null); } }',
                  type: 'esm',
                },
              },
              modulesRoot: fileURLToPath(new URL('.', import.meta.url)),
            },
            name: 'persistence-test',
          },
        },
      ],
    });
    database = (await miniflare.getD1Database('DB')) as unknown as D1Database;
    await applyMigrations(database, true);
    now = new Date('2026-12-16T12:00:00.000Z');
    repository = new D1ConversationRepository(database, () => now);
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await miniflare?.dispose();
  });

  it('clears existing test conversations and related records during migration', async () => {
    const legacy = (await miniflare.getD1Database(
      'LEGACY_DB',
    )) as unknown as D1Database;
    await applyMigrations(legacy, false);

    const seed = `
      INSERT INTO sessions VALUES ('session', '2026-12-16', '2026-12-16');
      INSERT INTO conversations VALUES ('chat', 'session', null, '2026-12-16', '2026-12-16');
      INSERT INTO requests (
        id, conversation_id, session_id, instruction_version, provider_name, provider_model,
        input_tokens, output_tokens, total_tokens, recorded_at
      ) VALUES ('request', 'chat', 'session', 'v1', 'groq', 'model', 4, 3, 7, '2026-12-16');
      UPDATE conversations SET last_request_id = 'request' WHERE id = 'chat';
      INSERT INTO messages (conversation_id, request_id, sequence, role, content, recorded_at)
      VALUES ('chat', 'request', 0, 'user', 'Pregunta de prueba', '2026-12-16');
      INSERT INTO request_knowledge_resources VALUES ('request', 0, 'resource', null);
    `;

    await legacy.batch(
      unstable_splitSqlQuery(seed).map((statement) =>
        legacy.prepare(statement),
      ),
    );
    await legacy.batch(
      unstable_splitSqlQuery(providerMigration).map((statement) =>
        legacy.prepare(statement),
      ),
    );

    for (const table of [
      'conversations',
      'requests',
      'messages',
      'request_knowledge_resources',
    ]) {
      await expect(
        legacy.prepare(`SELECT count(*) AS count FROM ${table}`).first(),
      ).resolves.toEqual({ count: 0 });
    }
  });

  it('reserves only one selection when two first requests compete', async () => {
    const first = createStart();
    const competing = {
      ...first,
      provider: { model: 'openai-model', name: 'openai' },
      requestId: 'request-2',
    };
    const results = await Promise.all([
      repository.startRequest(first),
      repository.startRequest(competing),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
    const winner = results[0] ? first : competing;
    const loser = results[0] ? competing : first;

    await expect(
      repository.findProvider(first.conversationId, first.sessionId),
    ).resolves.toEqual(winner.provider);

    await repository.failRequest({
      code: 'network',
      requestId: winner.requestId,
      retryable: true,
      source: winner.provider.name,
    });

    await expect(repository.startRequest(loser)).resolves.toBe(false);
    await expect(repository.startRequest(winner)).resolves.toBe(true);
  });

  it('records the request lifecycle, metadata, and knowledge resources', async () => {
    const started = await repository.startRequest(createStart());
    now = new Date('2026-12-16T12:00:02.000Z');
    await repository.completeRequest(createConversation(), [
      {
        content: 'Not persisted to minimize duplicated content.',
        id: 'resource-1',
        metadata: { version: '2026-12' },
      },
    ]);

    expect(started).toBe(true);
    await expect(repository.findById('conversation-1')).resolves.toEqual(
      createConversation(),
    );
    await expect(repository.findRequest(createStart())).resolves.toEqual({
      response: createResponse(),
      status: 'completed',
    });
    await expect(
      database
        .prepare(
          `SELECT role, recorded_at FROM messages
          WHERE conversation_id = ? ORDER BY sequence`,
        )
        .bind('conversation-1')
        .all(),
    ).resolves.toMatchObject({
      results: [
        { recorded_at: '2026-12-16T12:00:00.000Z', role: 'user' },
        { recorded_at: '2026-12-16T12:00:02.000Z', role: 'assistant' },
      ],
    });
    await expect(
      database
        .prepare(
          `SELECT resource_id, metadata_json
          FROM request_knowledge_resources WHERE request_id = ?`,
        )
        .bind('request-1')
        .first(),
    ).resolves.toEqual({
      metadata_json: '{"version":"2026-12"}',
      resource_id: 'resource-1',
    });
  });

  it('records active V3 in D1 without rewriting V2.1 history or switching models', async () => {
    const historical = createConversation();
    const start = createStart();
    const historicalVersion = FISICAMENTE_INSTRUCTIONS_V2_1.version;
    await repository.startRequest({
      ...start,
      instructionVersion: historicalVersion,
    });

    await repository.completeRequest(
      {
        ...historical,
        metadata: {
          ...historical.metadata,
          instructionVersion: historicalVersion,
        },
      },
      [],
    );

    const providerFetch = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        choices: [
          { message: { content: 'Respuesta nueva', role: 'assistant' } },
        ],
        model: start.provider.model,
        usage: { completion_tokens: 5, prompt_tokens: 10, total_tokens: 15 },
      }),
    );

    vi.stubGlobal('fetch', providerFetch);

    const env: Env = {
      AI_PROVIDER: 'groq',
      ALLOWED_ORIGIN: 'http://localhost:5173',
      DB: database,
      GROQ_API_KEY: 'test-key',
      GROQ_MAX_COMPLETION_TOKENS: '1024',
      GROQ_MODEL: 'new-default-model',
      PROVIDER_USAGE_LIMITER: {
        get: () => ({
          fetch: () => Promise.resolve(Response.json({ success: true })),
        }),
        idFromName: () => ({}),
      } as unknown as DurableObjectNamespace,
      REQUEST_RATE_LIMITER: { limit: async () => ({ success: true }) },
    };

    const response = await handleRequest(
      new Request('https://api.example.com/', {
        body: JSON.stringify({
          conversationId: start.conversationId,
          message: 'Pregunta nueva',
          requestId: 'request-2',
          sessionId: start.sessionId,
        }),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      }),
      env,
    );

    const activeVersion = FISICAMENTE_INSTRUCTIONS.version;
    expect(response.status).toBe(200);

    await expect(response.json()).resolves.toMatchObject({
      metadata: { instructionVersion: activeVersion, provider: start.provider },
    });

    expect(providerFetch).toHaveBeenCalledOnce();

    expect(
      JSON.parse(providerFetch.mock.calls[0][1]?.body as string),
    ).toMatchObject({
      model: start.provider.model,
      messages: [
        { content: FISICAMENTE_INSTRUCTIONS.content, role: 'system' },
        ...historical.messages,
        { content: 'Pregunta nueva', role: 'user' },
      ],
    });

    await expect(
      database
        .prepare('SELECT id, instruction_version FROM requests ORDER BY id')
        .all(),
    ).resolves.toMatchObject({
      results: [
        {
          id: start.requestId,
          instruction_version: historicalVersion,
        },
        {
          id: 'request-2',
          instruction_version: activeVersion,
        },
      ],
    });

    await expect(
      repository.findProvider(start.conversationId, start.sessionId),
    ).resolves.toEqual(start.provider);
  });

  it('reserves request identifiers idempotently without duplicating messages', async () => {
    expect(await repository.startRequest(createStart())).toBe(true);
    expect(await repository.startRequest(createStart())).toBe(false);

    await expect(countRows('requests')).resolves.toBe(1);
    await expect(countRows('messages')).resolves.toBe(1);
  });

  it('does not expose a request to mismatched identifiers or content', async () => {
    await repository.startRequest(createStart());
    await repository.completeRequest(createConversation(), []);

    await expect(
      repository.findRequest({
        ...createStart(),
        sessionId: 'another-session',
      }),
    ).resolves.toBeNull();
    await expect(
      repository.findRequest({
        ...createStart(),
        message: 'Different question',
      }),
    ).resolves.toBeNull();
  });

  it('does not retain data from a request identifier collision', async () => {
    await repository.startRequest(createStart());

    await expect(
      repository.startRequest({
        ...createStart(),
        conversationId: 'conversation-2',
        messages: [{ content: 'Private context', role: 'user' }],
        sessionId: 'pseudonymous-session-2',
      }),
    ).resolves.toBe(false);
    await expect(countRows('conversations')).resolves.toBe(1);
    await expect(countRows('sessions')).resolves.toBe(1);
    await expect(
      database
        .prepare(`SELECT count(*) AS count FROM messages WHERE content = ?`)
        .bind('Private context')
        .first<{ count: number }>(),
    ).resolves.toEqual({ count: 0 });
  });

  it('records safe processing errors without storing raw error details', async () => {
    await repository.startRequest(createStart());
    await repository.failRequest({
      code: 'network',
      requestId: 'request-1',
      retryable: true,
      source: 'groq',
    });

    await expect(repository.findRequest(createStart())).resolves.toEqual({
      retryable: true,
      status: 'failed',
    });
    await expect(
      database
        .prepare(
          `SELECT status, error_code, error_source, error_retryable, finished_at
          FROM requests WHERE id = ?`,
        )
        .bind('request-1')
        .first(),
    ).resolves.toEqual({
      error_code: 'network',
      error_retryable: 1,
      error_source: 'groq',
      finished_at: '2026-12-16T12:00:00.000Z',
      status: 'failed',
    });
    await expect(repository.findById('conversation-1')).resolves.toBeNull();
  });

  it('reopens a retryable failed request without duplicating its user message', async () => {
    await repository.startRequest(createStart());
    await repository.failRequest({
      code: 'network',
      requestId: 'request-1',
      retryable: true,
      source: 'groq',
    });

    await expect(repository.startRequest(createStart())).resolves.toBe(true);
    await repository.completeRequest(createConversation(), []);

    await expect(repository.findRequest(createStart())).resolves.toMatchObject({
      status: 'completed',
    });
    await expect(countRows('messages')).resolves.toBe(2);
  });

  it('preserves completed history while excluding failed messages from context', async () => {
    await repository.startRequest(createStart());
    await repository.completeRequest(createConversation(), []);
    await repository.startRequest({
      ...createStart(),
      message: 'Failed question',
      requestId: 'request-2',
    });
    await repository.failRequest({
      code: 'unavailable',
      requestId: 'request-2',
      retryable: true,
      source: 'openai',
    });

    await expect(repository.findById('conversation-1')).resolves.toEqual(
      createConversation(),
    );
    await expect(countRows('messages')).resolves.toBe(3);
  });

  it('reports concurrent processing requests as conflicts', async () => {
    await repository.startRequest(createStart());

    await expect(
      repository.startRequest({ ...createStart(), requestId: 'request-2' }),
    ).resolves.toBe(false);
    await expect(countRows('requests')).resolves.toBe(1);
  });

  it('expires abandoned processing reservations', async () => {
    await repository.startRequest(createStart());
    now = new Date('2026-12-16T12:02:01.000Z');

    await expect(repository.findRequest(createStart())).resolves.toEqual({
      retryable: true,
      status: 'failed',
    });
    await expect(
      repository.startRequest({ ...createStart(), requestId: 'request-2' }),
    ).resolves.toBe(true);
  });

  it('rejects completion when the request was not started', async () => {
    await expect(
      repository.completeRequest(createConversation(), []),
    ).rejects.toThrow('Conversation request could not be completed');
    await expect(countRows('messages')).resolves.toBe(0);
  });

  it('restores history after a service restart and replays completed requests', async () => {
    const firstProvider = createProvider('First answer');
    const firstService = createService(firstProvider);
    const firstRequest = {
      conversationId: 'conversation-1',
      message: 'First question',
      requestId: 'request-1',
      sessionId: 'pseudonymous-session-1',
    };
    const firstResponse = await firstService.process(firstRequest);
    const restartedProvider = createProvider('Second answer');
    const restartedService = createService(restartedProvider);

    await expect(restartedService.process(firstRequest)).resolves.toEqual(
      firstResponse,
    );
    expect(restartedProvider.generate).not.toHaveBeenCalled();

    await restartedService.process({
      ...firstRequest,
      message: 'Second question',
      requestId: 'request-2',
    });
    expect(restartedProvider.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [
          { content: 'First question', role: 'user' },
          { content: 'First answer', role: 'assistant' },
          { content: 'Second question', role: 'user' },
        ],
      }),
    );
  });

  it('imports initial client context before D1 becomes authoritative', async () => {
    const service = createService(createProvider('Current answer'));

    await service.process({
      conversationId: 'conversation-1',
      context: {
        conversationId: 'conversation-1',
        messages: [
          { content: 'Earlier question', role: 'user' },
          { content: 'Earlier answer', role: 'assistant' },
        ],
        sessionId: 'pseudonymous-session-1',
      },
      message: 'Current question',
      requestId: 'request-1',
      sessionId: 'pseudonymous-session-1',
    });

    await expect(repository.findById('conversation-1')).resolves.toMatchObject({
      messages: [
        { content: 'Earlier question', role: 'user' },
        { content: 'Earlier answer', role: 'assistant' },
        { content: 'Current question', role: 'user' },
        { content: 'Current answer', role: 'assistant' },
      ],
    });
  });
});

function createProvider(content: string) {
  return {
    generate: vi.fn<AIProvider['generate']>().mockResolvedValue({
      content,
      provider: { model: 'test-model', name: 'test-provider' },
      tokenUsage: { input: 2, output: 1, total: 3 },
    }),
  };
}

function createService(provider: AIProvider): ConversationService {
  return new ConversationService({
    instructions: { content: 'Test instructions', version: 'v1' },
    repository,
    routing: {
      create: () => provider,
      select: () => ({ model: 'test-model', name: 'test-provider' }),
    },
  });
}

function createStart() {
  return {
    conversationId: 'conversation-1',
    instructionVersion: 'v1',
    message: 'Question',
    messages: [],
    provider: { model: 'llama-3.3-70b-versatile', name: 'groq' },
    requestId: 'request-1',
    sessionId: 'pseudonymous-session-1',
  };
}

function createConversation(): Conversation {
  return {
    conversationId: 'conversation-1',
    lastRequestId: 'request-1',
    messages: [
      { content: 'Question', role: 'user' },
      { content: 'Answer', role: 'assistant' },
    ],
    metadata: {
      instructionVersion: 'v1',
      provider: { model: 'llama-3.3-70b-versatile', name: 'groq' },
      tokenUsage: { input: 20, output: 10, total: 30 },
    },
    sessionId: 'pseudonymous-session-1',
  };
}

function createResponse() {
  const conversation = createConversation();

  return {
    conversationId: conversation.conversationId,
    message: conversation.messages[1],
    metadata: conversation.metadata,
    requestId: conversation.lastRequestId,
    sessionId: conversation.sessionId,
  };
}

async function applyMigrations(
  target: D1Database,
  includeProvider: boolean,
): Promise<void> {
  await target.batch(
    unstable_splitSqlQuery(
      [
        initialMigration,
        requestIntegrityMigration,
        recordingMigration,
        archiveMigration,
        sessionArchiveMigration,
        ...(includeProvider ? [providerMigration] : []),
      ].join('\n'),
    ).map((statement) => target.prepare(statement)),
  );
}

async function countRows(table: string): Promise<number> {
  const result = await database
    .prepare(`SELECT count(*) AS count FROM ${table}`)
    .first<{ count: number }>();

  return result?.count ?? 0;
}
