import { fileURLToPath } from 'node:url';

import { Miniflare } from 'miniflare';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import initialMigration from '../migrations/0001_initial.sql?raw';
import requestIntegrityMigration from '../migrations/0002_request_integrity.sql?raw';
import recordingMigration from '../migrations/0003_conversation_recording.sql?raw';
import archiveMigration from '../migrations/0004_archive_queries.sql?raw';
import sessionArchiveMigration from '../migrations/0005_session_archive_queries.sql?raw';
import {
  ConversationService,
  type AIProvider,
  type Conversation,
} from '../src/conversation';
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
            env: { DB: { name: 'test-database', type: 'd1' } },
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
    await applyMigrations();
    now = new Date('2026-12-16T12:00:00.000Z');
    repository = new D1ConversationRepository(database, () => now);
  });

  afterEach(async () => {
    await miniflare?.dispose();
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
    provider,
    repository,
  });
}

function createStart() {
  return {
    conversationId: 'conversation-1',
    instructionVersion: 'v1',
    message: 'Question',
    messages: [],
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

async function applyMigrations(): Promise<void> {
  await database.batch(
    [
      initialMigration,
      requestIntegrityMigration,
      recordingMigration,
      archiveMigration,
      sessionArchiveMigration,
    ]
      .join('\n')
      .split(';')
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0)
      .map((statement) => database.prepare(statement)),
  );
}

async function countRows(table: string): Promise<number> {
  const result = await database
    .prepare(`SELECT count(*) AS count FROM ${table}`)
    .first<{ count: number }>();

  return result?.count ?? 0;
}
