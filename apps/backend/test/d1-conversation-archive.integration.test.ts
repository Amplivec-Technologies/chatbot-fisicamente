import { fileURLToPath } from 'node:url';

import { Miniflare } from 'miniflare';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import initialMigration from '../migrations/0001_initial.sql?raw';
import requestIntegrityMigration from '../migrations/0002_request_integrity.sql?raw';
import recordingMigration from '../migrations/0003_conversation_recording.sql?raw';
import archiveMigration from '../migrations/0004_archive_queries.sql?raw';
import sessionArchiveMigration from '../migrations/0005_session_archive_queries.sql?raw';
import providerMigration from '../migrations/0006_conversation_provider.sql?raw';
import { unstable_splitSqlQuery } from 'wrangler';
import type { Conversation } from '../src/conversation';
import {
  D1ConversationArchive,
  D1ConversationRepository,
} from '../src/persistence';

let archive: D1ConversationArchive;
let database: D1Database;
let miniflare: Miniflare;
let now: Date;
let repository: D1ConversationRepository;

describe('D1ConversationArchive', () => {
  beforeEach(async () => {
    miniflare = new Miniflare({
      workers: [
        {
          config: {
            compatibilityDate: '2026-12-11',
            env: { DB: { name: 'archive-test-database', type: 'd1' } },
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
            name: 'archive-test',
          },
        },
      ],
    });
    database = (await miniflare.getD1Database('DB')) as unknown as D1Database;
    await applyMigrations();
    now = new Date('2026-12-17T10:00:00.000Z');
    repository = new D1ConversationRepository(database, () => now);
    archive = new D1ConversationArchive(database, () => now);
  });

  afterEach(async () => {
    await miniflare?.dispose();
  });

  it('filters conversations by request metadata and session', async () => {
    await recordConversation({
      conversationId: 'conversation-groq',
      instructionVersion: 'v1',
      model: 'model-a',
      provider: 'groq',
      requestId: 'request-groq',
      sessionId: 'session-a',
    });
    now = new Date('2026-12-17T11:00:00.000Z');
    await recordConversation({
      conversationId: 'conversation-openai',
      instructionVersion: 'v2',
      model: 'model-b',
      provider: 'openai',
      requestId: 'request-openai',
      sessionId: 'session-b',
    });

    const result = await archive.list({
      from: '2026-12-17T09:00:00.000Z',
      instructionVersion: 'v1',
      limit: 10,
      model: 'model-a',
      provider: 'groq',
      sessionId: 'session-a',
      to: '2026-12-17T11:00:00.000Z',
    });

    expect(result).toMatchObject({
      conversations: [
        {
          conversationId: 'conversation-groq',
          instructionVersion: 'v1',
          messageCount: 2,
          model: 'model-a',
          provider: 'groq',
          requestCount: 1,
          sessionId: 'session-a',
        },
      ],
      nextCursor: null,
    });
  });

  it('reports the conversation provider and the latest matching request metadata', async () => {
    await recordConversation({
      conversationId: 'conversation-mixed',
      instructionVersion: 'v1',
      model: 'model-a',
      provider: 'groq',
      requestId: 'request-groq',
      sessionId: 'session-a',
    });
    now = new Date('2026-12-17T11:00:00.000Z');
    await recordConversation({
      conversationId: 'conversation-mixed',
      instructionVersion: 'v2',
      model: 'model-a',
      provider: 'groq',
      requestId: 'request-groq-2',
      sessionId: 'session-a',
    });

    const result = await archive.list({ limit: 10, provider: 'groq' });

    expect(result.conversations).toEqual([
      expect.objectContaining({
        conversationId: 'conversation-mixed',
        instructionVersion: 'v2',
        messageCount: 4,
        model: 'model-a',
        provider: 'groq',
        requestCount: 2,
      }),
    ]);
  });

  it('paginates deterministically by update time and identifier', async () => {
    await recordConversation({
      conversationId: 'conversation-a',
      instructionVersion: 'v1',
      model: 'model-a',
      provider: 'groq',
      requestId: 'request-a',
      sessionId: 'session-a',
    });
    now = new Date('2026-12-17T11:00:00.000Z');
    await recordConversation({
      conversationId: 'conversation-b',
      instructionVersion: 'v1',
      model: 'model-a',
      provider: 'groq',
      requestId: 'request-b',
      sessionId: 'session-b',
    });

    const first = await archive.list({ limit: 1 });
    now = new Date('2026-12-17T12:00:00.000Z');
    await recordConversation({
      conversationId: 'conversation-a',
      instructionVersion: 'v2',
      model: 'model-a',
      provider: 'groq',
      requestId: 'request-a-2',
      sessionId: 'session-a',
    });
    const second = await archive.list({
      cursor: first.nextCursor!,
      limit: 1,
    });

    expect(first.conversations[0].conversationId).toBe('conversation-b');
    expect(first.nextCursor).not.toBeNull();
    expect(second.conversations[0].conversationId).toBe('conversation-a');
    expect(second.conversations[0].requestCount).toBe(1);
    expect(second.nextCursor).toBeNull();
    await expect(
      archive.getById('conversation-a', first.nextCursor!.snapshotAt),
    ).resolves.toMatchObject({
      requests: [{ requestId: 'request-a' }],
    });
  });

  it('reconstructs messages and metadata in chronological order', async () => {
    await recordConversation({
      conversationId: 'conversation-a',
      instructionVersion: 'v1',
      model: 'model-a',
      provider: 'groq',
      requestId: 'request-a',
      sessionId: 'session-a',
    });

    await expect(archive.getById('conversation-a')).resolves.toEqual({
      conversationId: 'conversation-a',
      createdAt: '2026-12-17T10:00:00.000Z',
      messages: [
        {
          content: 'Question request-a',
          recordedAt: '2026-12-17T10:00:00.000Z',
          requestId: 'request-a',
          role: 'user',
          sequence: 0,
        },
        {
          content: 'Answer request-a',
          recordedAt: '2026-12-17T10:00:01.000Z',
          requestId: 'request-a',
          role: 'assistant',
          sequence: 1,
        },
      ],
      provider: { model: 'model-a', name: 'groq' },
      requests: [
        {
          error: null,
          finishedAt: '2026-12-17T10:00:01.000Z',
          instructionVersion: 'v1',
          knowledgeResources: [
            {
              metadata: { version: '2026-12' },
              position: 0,
              resourceId: 'resource-request-a',
            },
          ],
          provider: { model: 'model-a', name: 'groq' },
          recordedAt: '2026-12-17T10:00:00.000Z',
          requestId: 'request-a',
          status: 'completed',
          tokenUsage: { input: 2, output: 1, total: 3 },
        },
      ],
      sessionId: 'session-a',
      updatedAt: '2026-12-17T10:00:01.000Z',
    });
  });
});

interface RecordOptions {
  conversationId: string;
  instructionVersion: string;
  model: string;
  provider: string;
  requestId: string;
  sessionId: string;
}

async function recordConversation(options: RecordOptions): Promise<void> {
  const existing = await repository.findById(options.conversationId);
  await repository.startRequest({
    conversationId: options.conversationId,
    instructionVersion: options.instructionVersion,
    message: `Question ${options.requestId}`,
    messages: existing?.messages ?? [],
    provider: { model: options.model, name: options.provider },
    requestId: options.requestId,
    sessionId: options.sessionId,
  });
  now = new Date(now.getTime() + 1_000);
  const conversation: Conversation = {
    conversationId: options.conversationId,
    lastRequestId: options.requestId,
    messages: [
      ...(existing?.messages ?? []),
      { content: `Question ${options.requestId}`, role: 'user' },
      { content: `Answer ${options.requestId}`, role: 'assistant' },
    ],
    metadata: {
      instructionVersion: options.instructionVersion,
      provider: { model: options.model, name: options.provider },
      tokenUsage: { input: 2, output: 1, total: 3 },
    },
    sessionId: options.sessionId,
  };
  await repository.completeRequest(conversation, [
    {
      content: 'Not persisted.',
      id: `resource-${options.requestId}`,
      metadata: { version: '2026-12' },
    },
  ]);
}

async function applyMigrations(): Promise<void> {
  await database.batch(
    unstable_splitSqlQuery(
      [
        initialMigration,
        requestIntegrityMigration,
        recordingMigration,
        archiveMigration,
        sessionArchiveMigration,
        providerMigration,
      ].join('\n'),
    ).map((statement) => database.prepare(statement)),
  );
}
