import { fileURLToPath } from 'node:url';

import { Miniflare } from 'miniflare';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import initialMigration from '../migrations/0001_initial.sql?raw';
import requestIntegrityMigration from '../migrations/0002_request_integrity.sql?raw';
import type { Conversation } from '../src/conversation';
import { D1ConversationRepository } from '../src/persistence';

const recordedAt = new Date('2026-12-16T12:00:00.000Z');

let database: D1Database;
let miniflare: Miniflare;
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
    await database.batch(
      [initialMigration, requestIntegrityMigration]
        .join('\n')
        .split(';')
        .map((statement) => statement.trim())
        .filter((statement) => statement.length > 0)
        .map((statement) => database.prepare(statement)),
    );
    repository = new D1ConversationRepository(database, () => recordedAt);
  });

  afterEach(async () => {
    await miniflare?.dispose();
  });

  it('persists and reconstructs a complete conversation aggregate', async () => {
    const conversation = createConversation();

    await repository.save(conversation);

    await expect(
      repository.findById(conversation.conversationId),
    ).resolves.toEqual(conversation);
    await expect(countRows('sessions')).resolves.toBe(1);
    await expect(countRows('conversations')).resolves.toBe(1);
    await expect(countRows('requests')).resolves.toBe(1);
    await expect(countRows('messages')).resolves.toBe(2);
  });

  it('appends messages chronologically and returns the latest metadata', async () => {
    const first = createConversation();
    const second: Conversation = {
      ...first,
      lastRequestId: 'request-2',
      messages: [
        ...first.messages,
        { content: 'Second question', role: 'user' },
        { content: 'Second answer', role: 'assistant' },
      ],
      metadata: {
        instructionVersion: 'v2',
        provider: { model: 'gpt-4.1-mini', name: 'openai' },
        tokenUsage: { input: 30, output: 12, total: 42 },
      },
    };

    await repository.save(first);
    await repository.save(second);

    await expect(repository.findById(first.conversationId)).resolves.toEqual(
      second,
    );
    await expect(countRows('requests')).resolves.toBe(2);
    await expect(countRows('messages')).resolves.toBe(4);
  });

  it('treats an identical request retry as idempotent', async () => {
    const conversation = createConversation();

    await repository.save(conversation);
    await repository.save(conversation);

    await expect(countRows('requests')).resolves.toBe(1);
    await expect(countRows('messages')).resolves.toBe(2);
    await expect(
      repository.findById(conversation.conversationId),
    ).resolves.toEqual(conversation);
  });

  it('rejects appending another exchange for an existing request', async () => {
    const conversation = createConversation();
    await repository.save(conversation);

    await expect(
      repository.save({
        ...conversation,
        messages: [
          ...conversation.messages,
          { content: 'Question', role: 'user' },
          { content: 'Answer', role: 'assistant' },
        ],
      }),
    ).rejects.toThrow();
    await expect(
      repository.findById(conversation.conversationId),
    ).resolves.toEqual(conversation);
  });

  it('rejects reuse of a request identifier with different data atomically', async () => {
    const conversation = createConversation();
    await repository.save(conversation);
    const conflicting: Conversation = {
      ...conversation,
      metadata: {
        ...conversation.metadata,
        tokenUsage: { input: 100, output: 1, total: 101 },
      },
    };

    await expect(repository.save(conflicting)).rejects.toThrow();
    await expect(
      repository.findById(conversation.conversationId),
    ).resolves.toEqual(conversation);
    await expect(countRows('requests')).resolves.toBe(1);
  });

  it('prevents a conversation from being reassigned to another session', async () => {
    const conversation = createConversation();
    await repository.save(conversation);

    await expect(
      repository.save({
        ...conversation,
        lastRequestId: 'request-2',
        sessionId: 'pseudonymous-session-2',
      }),
    ).rejects.toThrow();
    await expect(
      repository.findById(conversation.conversationId),
    ).resolves.toEqual(conversation);
  });

  it('rejects a stale aggregate without regressing the latest request', async () => {
    const first = createConversation();
    const second: Conversation = {
      ...first,
      lastRequestId: 'request-2',
      messages: [
        ...first.messages,
        { content: 'Second question', role: 'user' },
        { content: 'Second answer', role: 'assistant' },
      ],
    };
    await repository.save(first);
    await repository.save(second);

    await expect(repository.save(first)).rejects.toThrow();
    await expect(repository.findById(first.conversationId)).resolves.toEqual(
      second,
    );
  });

  it('returns null for an unknown conversation', async () => {
    await expect(repository.findById('unknown')).resolves.toBeNull();
  });
});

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

async function countRows(table: string): Promise<number> {
  const result = await database
    .prepare(`SELECT count(*) AS count FROM ${table}`)
    .first<{ count: number }>();

  return result?.count ?? 0;
}
