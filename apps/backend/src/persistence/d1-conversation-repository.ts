import type {
  Conversation,
  ConversationMessage,
  ConversationRepository,
  ConversationRequestFailure,
  ConversationRequestStart,
  ConversationResponse,
  KnowledgeResource,
  ProviderMetadata,
  RecordedConversationRequest,
} from '../conversation';

interface MetadataRow {
  conversation_id: string;
  input_tokens: number;
  instruction_version: string;
  output_tokens: number;
  provider_model: string;
  provider_name: string;
  session_id: string;
  total_tokens: number;
}

interface ConversationRow extends MetadataRow {
  last_request_id: string;
  messages_json: string;
}

const PROCESSING_LEASE_MILLISECONDS = 120_000;

interface RequestRow extends MetadataRow {
  assistant_content: string | null;
  error_retryable: number | null;
  recorded_at: string;
  request_id: string;
  status: 'completed' | 'failed' | 'processing';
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
          conversations.provider_name,
          conversations.provider_model,
          requests.input_tokens,
          requests.output_tokens,
          requests.total_tokens,
          COALESCE((
            SELECT json_group_array(json_object(
              'role', ordered_messages.role,
              'content', ordered_messages.content
            ))
            FROM (
              SELECT messages.role, messages.content
              FROM messages
              LEFT JOIN requests AS message_requests
                ON message_requests.id = messages.request_id
              WHERE
                messages.conversation_id = conversations.id AND
                (messages.request_id IS NULL OR
                  message_requests.status = 'completed')
              ORDER BY messages.sequence
            ) AS ordered_messages
          ), '[]') AS messages_json
        FROM conversations
        INNER JOIN requests
          ON requests.id = conversations.last_request_id
          AND requests.conversation_id = conversations.id
          AND requests.status = 'completed'
        WHERE conversations.id = ?`,
      )
      .bind(conversationId)
      .first<ConversationRow>();

    if (conversation === null) {
      return null;
    }

    return toConversation(conversation);
  }

  async findProvider(
    conversationId: string,
    sessionId: string,
  ): Promise<ProviderMetadata | null> {
    return this.#database
      .prepare(
        `SELECT provider_name AS name, provider_model AS model
        FROM conversations
        WHERE id = ? AND session_id = ? AND provider_name IS NOT NULL`,
      )
      .bind(conversationId, sessionId)
      .first<ProviderMetadata>();
  }

  async findRequest(
    lookup: Pick<
      ConversationRequestStart,
      'conversationId' | 'message' | 'requestId' | 'sessionId'
    >,
  ): Promise<RecordedConversationRequest | null> {
    const recorded = await this.#database
      .prepare(
        `SELECT
          requests.id AS request_id,
          requests.status,
          requests.conversation_id,
          requests.session_id,
          requests.instruction_version,
          conversations.provider_name,
          conversations.provider_model,
          requests.input_tokens,
          requests.output_tokens,
          requests.total_tokens,
          requests.recorded_at,
          requests.error_retryable,
          messages.content AS assistant_content
        FROM requests
        INNER JOIN conversations ON conversations.id = requests.conversation_id
        LEFT JOIN messages
          ON messages.request_id = requests.id AND messages.role = 'assistant'
        INNER JOIN messages AS user_message
          ON user_message.request_id = requests.id AND user_message.role = 'user'
        WHERE
          requests.id = ? AND requests.conversation_id = ? AND
          requests.session_id = ? AND user_message.content = ?`,
      )
      .bind(
        lookup.requestId,
        lookup.conversationId,
        lookup.sessionId,
        lookup.message,
      )
      .first<RequestRow>();

    if (recorded === null) {
      return null;
    }

    if (
      recorded.status === 'processing' &&
      Date.parse(recorded.recorded_at) <=
        this.#now().getTime() - PROCESSING_LEASE_MILLISECONDS
    ) {
      await this.failRequest({
        code: 'processing_timeout',
        requestId: recorded.request_id,
        retryable: true,
        source: 'conversation',
      });

      return { retryable: true, status: 'failed' };
    }

    if (recorded.status !== 'completed') {
      return recorded.status === 'failed'
        ? { retryable: recorded.error_retryable === 1, status: 'failed' }
        : { status: 'processing' };
    }

    if (recorded.assistant_content === null) {
      throw new Error('Completed request has no assistant message');
    }

    return {
      response: toResponse(recorded, recorded.assistant_content),
      status: 'completed',
    };
  }

  async startRequest(request: ConversationRequestStart): Promise<boolean> {
    const recordedAt = this.#now().toISOString();
    const staleBefore = new Date(
      this.#now().getTime() - PROCESSING_LEASE_MILLISECONDS,
    ).toISOString();

    await this.#database
      .prepare(
        `UPDATE requests SET
          status = 'failed', error_code = 'processing_timeout',
          error_source = 'conversation', error_retryable = 1,
          finished_at = ?
        WHERE
          conversation_id = ? AND session_id = ?
          AND status = 'processing' AND recorded_at <= ?`,
      )
      .bind(recordedAt, request.conversationId, request.sessionId, staleBefore)
      .run();

    let results: D1Result[];

    try {
      results = await this.#database.batch([
        this.#database
          .prepare(
            `INSERT INTO sessions (id, created_at, last_seen_at)
          VALUES (?, ?, ?)
          ON CONFLICT (id) DO UPDATE SET last_seen_at = excluded.last_seen_at`,
          )
          .bind(request.sessionId, recordedAt, recordedAt),
        this.#database
          .prepare(
            `INSERT INTO conversations (
            id, session_id, last_request_id, created_at, updated_at,
            provider_name, provider_model
          ) VALUES (?, ?, NULL, ?, ?, ?, ?)
          ON CONFLICT (id) DO UPDATE SET
            provider_name = excluded.provider_name, provider_model = excluded.provider_model
          WHERE conversations.session_id = excluded.session_id
            AND conversations.provider_name IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM requests
              WHERE conversation_id = excluded.id AND status = 'processing'
            )`,
          )
          .bind(
            request.conversationId,
            request.sessionId,
            recordedAt,
            recordedAt,
            request.provider?.name ?? null,
            request.provider?.model ?? null,
          ),
        this.#database
          .prepare(
            `INSERT INTO requests (
              id, conversation_id, session_id, instruction_version,
              provider_name, provider_model, input_tokens, output_tokens,
              total_tokens, recorded_at, status
            )
            SELECT ?, ?, ?, ?, '', '', 0, 0, 0, ?, 'processing'
            WHERE EXISTS (
              SELECT 1 FROM conversations
              WHERE id = ? AND session_id = ?
                AND (? IS NULL OR (provider_name = ? AND provider_model = ?))
            ) AND NOT EXISTS (
              SELECT 1 FROM requests
              WHERE conversation_id = ? AND status = 'processing'
            )
            ON CONFLICT (id) DO UPDATE SET
              status = 'processing', recorded_at = excluded.recorded_at,
              finished_at = NULL, error_code = NULL, error_source = NULL,
              error_retryable = NULL
            WHERE
              requests.conversation_id = excluded.conversation_id AND
              requests.session_id = excluded.session_id AND
              requests.instruction_version = excluded.instruction_version AND
              requests.status = 'failed' AND requests.error_retryable = 1 AND
              EXISTS (
                SELECT 1 FROM messages
                WHERE
                  request_id = requests.id AND role = 'user' AND content = ?
              )`,
          )
          .bind(
            request.requestId,
            request.conversationId,
            request.sessionId,
            request.instructionVersion,
            recordedAt,
            request.conversationId,
            request.sessionId,
            request.provider?.name ?? null,
            request.provider?.name ?? null,
            request.provider?.model ?? null,
            request.conversationId,
            request.message,
          ),
        this.#database
          .prepare(
            `INSERT INTO messages (
              conversation_id, request_id, sequence, role, content, recorded_at
            )
            SELECT
              ?, NULL, CAST(key AS INTEGER),
              json_extract(value, '$.role'),
              json_extract(value, '$.content'), ?
            FROM json_each(?)
            WHERE
              EXISTS (
                SELECT 1 FROM requests
                WHERE id = ? AND conversation_id = ? AND status = 'processing'
              ) AND
              NOT EXISTS (
                SELECT 1 FROM messages WHERE conversation_id = ?
              )`,
          )
          .bind(
            request.conversationId,
            recordedAt,
            JSON.stringify(request.messages),
            request.requestId,
            request.conversationId,
            request.conversationId,
          ),
        this.#database
          .prepare(
            `INSERT INTO messages (
            conversation_id, request_id, sequence, role, content, recorded_at
          )
          SELECT
            ?, ?,
            COALESCE((SELECT max(sequence) + 1 FROM messages WHERE conversation_id = ?), 0),
            'user', ?, ?
          WHERE
            EXISTS (
              SELECT 1 FROM requests
              WHERE id = ? AND conversation_id = ? AND status = 'processing'
            ) AND
            NOT EXISTS (
              SELECT 1 FROM messages WHERE request_id = ? AND role = 'user'
            )`,
          )
          .bind(
            request.conversationId,
            request.requestId,
            request.conversationId,
            request.message,
            recordedAt,
            request.requestId,
            request.conversationId,
            request.requestId,
          ),
      ]);
    } catch (error) {
      throw error;
    }

    if (results[2]?.meta.changes === 1) {
      return true;
    }

    await this.#database.batch([
      this.#database
        .prepare(
          `DELETE FROM conversations
          WHERE id = ? AND session_id = ? AND last_request_id IS NULL AND NOT EXISTS (
            SELECT 1 FROM requests WHERE conversation_id = conversations.id
          )`,
        )
        .bind(request.conversationId, request.sessionId),
      this.#database
        .prepare(
          `DELETE FROM sessions
          WHERE id = ? AND NOT EXISTS (
            SELECT 1 FROM conversations WHERE session_id = sessions.id
          )`,
        )
        .bind(request.sessionId),
    ]);

    return false;
  }

  async completeRequest(
    conversation: Conversation,
    knowledge: readonly KnowledgeResource[],
  ): Promise<void> {
    assertCompletedConversation(conversation);

    const recordedAt = this.#now().toISOString();
    const { conversationId, lastRequestId, metadata, sessionId } = conversation;
    const assistantMessage = conversation.messages.at(-1)!;
    const results = await this.#database.batch([
      this.#database
        .prepare(
          `UPDATE requests SET
            input_tokens = ?,
            output_tokens = ?, total_tokens = ?, status = 'completed',
            error_code = NULL, error_source = NULL, error_retryable = NULL,
            finished_at = ?
          WHERE
            id = ? AND conversation_id = ? AND session_id = ? AND
            instruction_version = ? AND status = 'processing'`,
        )
        .bind(
          metadata.tokenUsage.input,
          metadata.tokenUsage.output,
          metadata.tokenUsage.total,
          recordedAt,
          lastRequestId,
          conversationId,
          sessionId,
          metadata.instructionVersion,
        ),
      this.#database
        .prepare(
          `INSERT INTO messages (
            conversation_id, request_id, sequence, role, content, recorded_at
          )
          SELECT
            ?, ?,
            COALESCE((SELECT max(sequence) + 1 FROM messages WHERE conversation_id = ?), 0),
            'assistant', ?, ?
          WHERE EXISTS (
            SELECT 1 FROM requests
            WHERE id = ? AND conversation_id = ? AND status = 'completed'
          )`,
        )
        .bind(
          conversationId,
          lastRequestId,
          conversationId,
          assistantMessage.content,
          recordedAt,
          lastRequestId,
          conversationId,
        ),
      this.#database
        .prepare(
          `INSERT INTO request_knowledge_resources (
            request_id, position, resource_id, metadata_json
          )
          SELECT
            ?,
            CAST(json_extract(value, '$.position') AS INTEGER),
            json_extract(value, '$.resourceId'),
            json_extract(value, '$.metadataJson')
          FROM json_each(?)
          WHERE EXISTS (
            SELECT 1 FROM requests
            WHERE id = ? AND conversation_id = ? AND status = 'completed'
          )
          ON CONFLICT (request_id, position) DO NOTHING`,
        )
        .bind(
          lastRequestId,
          JSON.stringify(
            knowledge.map((resource, position) => ({
              metadataJson:
                resource.metadata?.version === undefined
                  ? null
                  : JSON.stringify({ version: resource.metadata.version }),
              position,
              resourceId: resource.id,
            })),
          ),
          lastRequestId,
          conversationId,
        ),
      this.#database
        .prepare(
          `UPDATE conversations
          SET last_request_id = ?, updated_at = ?
          WHERE
            id = ? AND session_id = ? AND
            EXISTS (
              SELECT 1 FROM requests
              WHERE id = ? AND conversation_id = ? AND status = 'completed'
            )`,
        )
        .bind(
          lastRequestId,
          recordedAt,
          conversationId,
          sessionId,
          lastRequestId,
          conversationId,
        ),
    ]);

    if (results[0]?.meta.changes !== 1 || results[3]?.meta.changes !== 1) {
      throw new Error('Conversation request could not be completed');
    }
  }

  async failRequest(failure: ConversationRequestFailure): Promise<void> {
    const recordedAt = this.#now().toISOString();
    const result = await this.#database
      .prepare(
        `UPDATE requests SET
          status = 'failed', error_code = ?, error_source = ?,
          error_retryable = ?, finished_at = ?
        WHERE id = ? AND status = 'processing'`,
      )
      .bind(
        failure.code,
        failure.source,
        failure.retryable ? 1 : 0,
        recordedAt,
        failure.requestId,
      )
      .run();

    if (result.meta.changes !== 1) {
      throw new Error('Conversation request failure could not be recorded');
    }
  }
}

function toConversation(row: ConversationRow): Conversation {
  return {
    conversationId: row.conversation_id,
    lastRequestId: row.last_request_id,
    messages: JSON.parse(row.messages_json) as ConversationMessage[],
    metadata: toMetadata(row),
    sessionId: row.session_id,
  };
}

function toResponse(
  row: RequestRow,
  assistantContent: string,
): ConversationResponse {
  return {
    conversationId: row.conversation_id,
    message: { content: assistantContent, role: 'assistant' },
    metadata: toMetadata(row),
    requestId: row.request_id,
    sessionId: row.session_id,
  };
}

function toMetadata(row: MetadataRow): Conversation['metadata'] {
  return {
    instructionVersion: row.instruction_version,
    provider: { model: row.provider_model, name: row.provider_name },
    tokenUsage: {
      input: row.input_tokens,
      output: row.output_tokens,
      total: row.total_tokens,
    },
  };
}

function assertCompletedConversation(conversation: Conversation): void {
  if (
    conversation.messages.length < 2 ||
    conversation.messages.at(-2)?.role !== 'user' ||
    conversation.messages.at(-1)?.role !== 'assistant'
  ) {
    throw new TypeError(
      'A persisted request must end with a user and assistant message',
    );
  }
}
