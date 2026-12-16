import type {
  Conversation,
  ConversationMessage,
  ConversationRepository,
} from '../conversation';

interface ConversationRow {
  conversation_id: string;
  input_tokens: number;
  instruction_version: string;
  last_request_id: string;
  output_tokens: number;
  provider_model: string;
  provider_name: string;
  session_id: string;
  total_tokens: number;
}

interface MessageRow {
  content: string;
  role: ConversationMessage['role'];
}

export class D1ConversationRepository implements ConversationRepository {
  readonly #database: D1Database;
  readonly #now: () => Date;

  constructor(database: D1Database, now: () => Date = () => new Date()) {
    this.#database = database;
    this.#now = now;
  }

  async findById(conversationId: string): Promise<Conversation | null> {
    const conversation = await this.#database
      .prepare(
        `SELECT
          conversations.id AS conversation_id,
          conversations.session_id,
          conversations.last_request_id,
          requests.instruction_version,
          requests.provider_name,
          requests.provider_model,
          requests.input_tokens,
          requests.output_tokens,
          requests.total_tokens
        FROM conversations
        INNER JOIN requests
          ON requests.id = conversations.last_request_id
          AND requests.conversation_id = conversations.id
        WHERE conversations.id = ?`,
      )
      .bind(conversationId)
      .first<ConversationRow>();

    if (conversation === null) {
      return null;
    }

    const { results: messages } = await this.#database
      .prepare(
        `SELECT role, content
        FROM messages
        WHERE conversation_id = ?
        ORDER BY sequence`,
      )
      .bind(conversationId)
      .all<MessageRow>();

    return {
      conversationId: conversation.conversation_id,
      lastRequestId: conversation.last_request_id,
      messages,
      metadata: {
        instructionVersion: conversation.instruction_version,
        provider: {
          model: conversation.provider_model,
          name: conversation.provider_name,
        },
        tokenUsage: {
          input: conversation.input_tokens,
          output: conversation.output_tokens,
          total: conversation.total_tokens,
        },
      },
      sessionId: conversation.session_id,
    };
  }

  async save(conversation: Conversation): Promise<void> {
    assertCompletedConversation(conversation);

    const recordedAt = this.#now().toISOString();
    const { conversationId, lastRequestId, metadata, sessionId } = conversation;
    const messages = conversation.messages.map((message, sequence) => ({
      ...message,
      requestId:
        sequence >= conversation.messages.length - 2 ? lastRequestId : null,
      sequence,
    }));

    await this.#database.batch([
      this.#database
        .prepare(
          `INSERT INTO sessions (id, created_at, last_seen_at)
          VALUES (?, ?, ?)
          ON CONFLICT (id) DO UPDATE SET last_seen_at = excluded.last_seen_at`,
        )
        .bind(sessionId, recordedAt, recordedAt),
      this.#database
        .prepare(
          `INSERT INTO conversations (
            id, session_id, last_request_id, created_at, updated_at
          ) VALUES (?, ?, NULL, ?, ?)
          ON CONFLICT (id) DO UPDATE SET updated_at = excluded.updated_at
          WHERE conversations.session_id = excluded.session_id`,
        )
        .bind(conversationId, sessionId, recordedAt, recordedAt),
      this.#database
        .prepare(
          `INSERT INTO requests (
            id, conversation_id, session_id, instruction_version,
            provider_name, provider_model, input_tokens, output_tokens,
            total_tokens, recorded_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (id) DO UPDATE SET input_tokens = CASE WHEN
            requests.conversation_id = excluded.conversation_id AND
            requests.session_id = excluded.session_id AND
            requests.instruction_version = excluded.instruction_version AND
            requests.provider_name = excluded.provider_name AND
            requests.provider_model = excluded.provider_model AND
            requests.input_tokens = excluded.input_tokens AND
            requests.output_tokens = excluded.output_tokens AND
            requests.total_tokens = excluded.total_tokens
          THEN requests.input_tokens ELSE -1 END`,
        )
        .bind(
          lastRequestId,
          conversationId,
          sessionId,
          metadata.instructionVersion,
          metadata.provider.name,
          metadata.provider.model,
          metadata.tokenUsage.input,
          metadata.tokenUsage.output,
          metadata.tokenUsage.total,
          recordedAt,
        ),
      this.#database
        .prepare(
          `INSERT INTO messages (
            conversation_id, request_id, sequence, role, content, recorded_at
          )
          SELECT
            ?,
            json_extract(value, '$.requestId'),
            CAST(json_extract(value, '$.sequence') AS INTEGER),
            json_extract(value, '$.role'),
            json_extract(value, '$.content'),
            ?
          FROM json_each(?)
          WHERE true
          ON CONFLICT (conversation_id, sequence) DO UPDATE SET
            sequence = CASE WHEN
              messages.role = excluded.role AND
              messages.content = excluded.content AND
              (excluded.request_id IS NULL OR
                messages.request_id = excluded.request_id)
            THEN messages.sequence ELSE -1 END`,
        )
        .bind(conversationId, recordedAt, JSON.stringify(messages)),
      this.#database
        .prepare(
          `UPDATE conversations
          SET
            last_request_id = CASE WHEN
              last_request_id IS NULL OR
              last_request_id = ? OR
              COALESCE((
                SELECT max(sequence)
                FROM messages
                WHERE
                  conversation_id = conversations.id AND
                  request_id = conversations.last_request_id
              ), -1) = ?
            THEN ? ELSE '' END,
            updated_at = ?
          WHERE id = ? AND session_id = ?`,
        )
        .bind(
          lastRequestId,
          messages.length - 3,
          lastRequestId,
          recordedAt,
          conversationId,
          sessionId,
        ),
    ]);
  }
}

function assertCompletedConversation(conversation: Conversation): void {
  const { messages } = conversation;

  if (
    messages.length < 2 ||
    messages.at(-2)?.role !== 'user' ||
    messages.at(-1)?.role !== 'assistant'
  ) {
    throw new TypeError(
      'A persisted request must end with a user and assistant message',
    );
  }
}
