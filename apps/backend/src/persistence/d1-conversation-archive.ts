export interface ConversationArchiveFilters {
  cursor?: {
    createdAt: string;
    filterFingerprint: string;
    id: string;
    snapshotAt: string;
  };
  filterFingerprint?: string;
  from?: string;
  instructionVersion?: string;
  limit: number;
  model?: string;
  provider?: string;
  sessionId?: string;
  to?: string;
}

export class ConversationArchiveLimitError extends Error {
  constructor() {
    super('The conversation exceeds the archive read limit');
    this.name = 'ConversationArchiveLimitError';
  }
}

export interface ConversationArchiveSummary {
  conversationId: string;
  createdAt: string;
  instructionVersion: string | null;
  messageCount: number;
  model: string | null;
  payloadBytes: number;
  provider: string | null;
  requestCount: number;
  resourceCount: number;
  sessionId: string;
  updatedAt: string;
}

export interface ArchivedConversation {
  conversationId: string;
  createdAt: string;
  messages: ArchivedMessage[];
  provider: ArchivedRequest['provider'];
  requests: ArchivedRequest[];
  sessionId: string;
  updatedAt: string;
}

export interface ArchivedMessage {
  content: string;
  recordedAt: string;
  requestId: string | null;
  role: 'assistant' | 'user';
  sequence: number;
}

export interface ArchivedRequest {
  error: { code: string; retryable: boolean; source: string } | null;
  finishedAt: string | null;
  instructionVersion: string;
  knowledgeResources: Array<{
    metadata: Readonly<Record<string, string>> | null;
    position: number;
    resourceId: string;
  }>;
  provider: { model: string; name: string } | null;
  recordedAt: string;
  requestId: string;
  status: 'completed' | 'failed' | 'processing';
  tokenUsage: { input: number; output: number; total: number } | null;
}

interface SummaryRow {
  conversation_id: string;
  created_at: string;
  instruction_version: string | null;
  message_count: number;
  payload_bytes: number;
  provider_model: string | null;
  provider_name: string | null;
  request_count: number;
  resource_count: number;
  session_id: string;
  updated_at: string;
}

interface ConversationRow {
  id: string;
  session_id: string;
  created_at: string;
  message_count: number;
  payload_bytes: number;
  provider_name: string | null;
  provider_model: string | null;
  request_count: number;
  resource_count: number;
  updated_at: string;
}

interface MessageRow {
  content: string;
  recorded_at: string;
  request_id: string | null;
  role: 'assistant' | 'user';
  sequence: number;
}

interface RequestRow {
  error_code: string | null;
  error_retryable: number | null;
  error_source: string | null;
  finished_at: string | null;
  id: string;
  input_tokens: number;
  instruction_version: string;
  output_tokens: number;
  provider_model: string;
  provider_name: string;
  recorded_at: string;
  status: ArchivedRequest['status'];
  total_tokens: number;
}

interface KnowledgeRow {
  metadata_json: string | null;
  position: number;
  request_id: string;
  resource_id: string;
}

export class D1ConversationArchive {
  readonly #database: D1Database;
  readonly #now: () => Date;

  constructor(database: D1Database, now: () => Date = () => new Date()) {
    this.#database = database;
    this.#now = now;
  }

  async list(filters: ConversationArchiveFilters): Promise<{
    conversations: ConversationArchiveSummary[];
    nextCursor: {
      createdAt: string;
      filterFingerprint: string;
      id: string;
      snapshotAt: string;
    } | null;
    snapshotAt: string;
  }> {
    const conditions: string[] = [];
    const conditionValues: Array<number | string> = [];
    const snapshotAt = filters.cursor?.snapshotAt ?? this.#now().toISOString();

    if (filters.sessionId !== undefined) {
      conditions.push('conversations.session_id = ?');
      conditionValues.push(filters.sessionId);
    }

    conditions.push('conversations.created_at <= ?');
    conditionValues.push(snapshotAt);

    if (filters.cursor !== undefined) {
      conditions.push(
        `(conversations.created_at < ? OR
          (conversations.created_at = ? AND conversations.id < ?))`,
      );
      conditionValues.push(
        filters.cursor.createdAt,
        filters.cursor.createdAt,
        filters.cursor.id,
      );
    }

    const requestConditions = [
      'requests.finished_at <= archive_parameters.snapshot_at',
    ];
    const requestValues: string[] = [];

    for (const [value, sql] of [
      [filters.from, 'requests.recorded_at >= ?'],
      [filters.to, 'requests.recorded_at < ?'],
      [filters.provider, 'conversations.provider_name = ?'],
      [filters.model, 'conversations.provider_model = ?'],
      [filters.instructionVersion, 'requests.instruction_version = ?'],
    ] as const) {
      if (value !== undefined) {
        requestConditions.push(sql);
        requestValues.push(value);
      }
    }

    const { results } = await this.#database
      .prepare(
        `WITH archive_parameters AS (SELECT ? AS snapshot_at)
        SELECT
          conversations.id AS conversation_id,
          conversations.session_id,
          conversations.created_at,
          min(
            conversations.updated_at,
            archive_parameters.snapshot_at
          ) AS updated_at,
          conversations.provider_name,
          conversations.provider_model,
          latest.instruction_version,
          (SELECT count(*) FROM requests
            WHERE conversation_id = conversations.id
              AND finished_at <= archive_parameters.snapshot_at) AS request_count,
          (SELECT count(*) FROM messages
            INNER JOIN requests ON requests.id = messages.request_id
            WHERE messages.conversation_id = conversations.id
              AND requests.finished_at <= archive_parameters.snapshot_at
          ) AS message_count,
          (SELECT count(*) FROM request_knowledge_resources AS resources
            INNER JOIN requests ON requests.id = resources.request_id
            WHERE requests.conversation_id = conversations.id
              AND requests.finished_at <= archive_parameters.snapshot_at
          ) AS resource_count,
          (SELECT coalesce(sum(length(CAST(messages.content AS BLOB))), 0)
            FROM messages
            INNER JOIN requests ON requests.id = messages.request_id
            WHERE messages.conversation_id = conversations.id
              AND requests.finished_at <= archive_parameters.snapshot_at) +
          (SELECT coalesce(sum(
              length(CAST(resources.resource_id AS BLOB)) +
              length(CAST(coalesce(resources.metadata_json, '') AS BLOB))
            ), 0) FROM request_knowledge_resources AS resources
            INNER JOIN requests ON requests.id = resources.request_id
            WHERE requests.conversation_id = conversations.id
              AND requests.finished_at <= archive_parameters.snapshot_at
          ) AS payload_bytes
        FROM conversations
        CROSS JOIN archive_parameters
        INNER JOIN requests AS latest ON latest.id = (
          SELECT requests.id FROM requests
          WHERE requests.conversation_id = conversations.id
          ${requestConditions.map((condition) => `AND ${condition}`).join('\n')}
          ORDER BY requests.recorded_at DESC, requests.id DESC
          LIMIT 1
        )
        WHERE ${conditions.join(' AND ')}
        ORDER BY conversations.created_at DESC, conversations.id DESC
        LIMIT ?`,
      )
      .bind(snapshotAt, ...requestValues, ...conditionValues, filters.limit + 1)
      .all<SummaryRow>();
    const hasNext = results.length > filters.limit;
    const selected = hasNext ? results.slice(0, filters.limit) : results;
    const last = selected.at(-1);

    return {
      conversations: selected.map(toSummary),
      nextCursor:
        hasNext && last !== undefined
          ? {
              id: last.conversation_id,
              filterFingerprint: filters.filterFingerprint ?? '',
              snapshotAt,
              createdAt: last.created_at,
            }
          : null,
      snapshotAt,
    };
  }

  async getById(
    conversationId: string,
    snapshotAt = this.#now().toISOString(),
  ): Promise<ArchivedConversation | null> {
    const conversation = await this.#database
      .prepare(
        `WITH archive_parameters AS (SELECT ? AS snapshot_at)
        SELECT
          conversations.id,
          conversations.session_id,
          conversations.created_at,
          conversations.updated_at,
          conversations.provider_name,
          conversations.provider_model,
          (SELECT count(*) FROM messages
            INNER JOIN requests ON requests.id = messages.request_id
            WHERE messages.conversation_id = conversations.id
              AND requests.finished_at <= archive_parameters.snapshot_at
          ) AS message_count,
          (SELECT count(*) FROM requests
            WHERE conversation_id = conversations.id
              AND finished_at <= archive_parameters.snapshot_at
          ) AS request_count,
          (SELECT count(*) FROM request_knowledge_resources AS resources
            INNER JOIN requests ON requests.id = resources.request_id
            WHERE requests.conversation_id = conversations.id
              AND requests.finished_at <= archive_parameters.snapshot_at
          ) AS resource_count,
          (SELECT coalesce(sum(length(CAST(messages.content AS BLOB))), 0)
            FROM messages
            INNER JOIN requests ON requests.id = messages.request_id
            WHERE messages.conversation_id = conversations.id
              AND requests.finished_at <= archive_parameters.snapshot_at) +
          (SELECT coalesce(sum(
              length(CAST(resources.resource_id AS BLOB)) +
              length(CAST(coalesce(resources.metadata_json, '') AS BLOB))
            ), 0) FROM request_knowledge_resources AS resources
            INNER JOIN requests ON requests.id = resources.request_id
            WHERE requests.conversation_id = conversations.id
              AND requests.finished_at <= archive_parameters.snapshot_at
          ) AS payload_bytes
        FROM conversations
        CROSS JOIN archive_parameters
        WHERE conversations.id = ?`,
      )
      .bind(snapshotAt, conversationId)
      .first<ConversationRow>();

    if (conversation === null) {
      return null;
    }

    if (
      conversation.message_count > 1_000 ||
      conversation.request_count > 500 ||
      conversation.resource_count > 1_000 ||
      conversation.payload_bytes > 8_000_000
    ) {
      throw new ConversationArchiveLimitError();
    }

    const [requestResult, messageResult, knowledgeResult] =
      await this.#database.batch([
        this.#database
          .prepare(
            `SELECT
              requests.id, instruction_version,
              conversations.provider_name, conversations.provider_model,
              input_tokens, output_tokens, total_tokens, recorded_at, status,
              error_code, error_source, error_retryable, finished_at
            FROM requests
            INNER JOIN conversations ON conversations.id = requests.conversation_id
            WHERE conversation_id = ? AND finished_at <= ?
            ORDER BY recorded_at, requests.id`,
          )
          .bind(conversationId, snapshotAt),
        this.#database
          .prepare(
            `SELECT
              messages.request_id, messages.sequence, messages.role,
              messages.content, messages.recorded_at
            FROM messages
            INNER JOIN requests ON requests.id = messages.request_id
            WHERE messages.conversation_id = ? AND requests.finished_at <= ?
            ORDER BY messages.sequence`,
          )
          .bind(conversationId, snapshotAt),
        this.#database
          .prepare(
            `SELECT
              resources.request_id, resources.position, resources.resource_id,
              resources.metadata_json
            FROM request_knowledge_resources AS resources
            INNER JOIN requests ON requests.id = resources.request_id
            WHERE requests.conversation_id = ? AND requests.finished_at <= ?
            ORDER BY resources.request_id, resources.position`,
          )
          .bind(conversationId, snapshotAt),
      ]);
    const knowledge = groupKnowledge(
      knowledgeResult.results as unknown as KnowledgeRow[],
    );

    return {
      conversationId: conversation.id,
      createdAt: conversation.created_at,
      messages: (messageResult.results as unknown as MessageRow[]).map(
        (message) => ({
          content: message.content,
          recordedAt: message.recorded_at,
          requestId: message.request_id,
          role: message.role,
          sequence: message.sequence,
        }),
      ),
      provider:
        conversation.provider_name === null ||
        conversation.provider_model === null
          ? null
          : {
              name: conversation.provider_name,
              model: conversation.provider_model,
            },
      requests: (requestResult.results as unknown as RequestRow[]).map(
        (request) => toRequest(request, knowledge.get(request.id) ?? []),
      ),
      sessionId: conversation.session_id,
      updatedAt:
        conversation.updated_at <= snapshotAt
          ? conversation.updated_at
          : snapshotAt,
    };
  }
}

function toSummary(row: SummaryRow): ConversationArchiveSummary {
  return {
    conversationId: row.conversation_id,
    createdAt: row.created_at,
    instructionVersion: row.instruction_version,
    messageCount: row.message_count,
    model: row.provider_model,
    payloadBytes: row.payload_bytes,
    provider: row.provider_name,
    requestCount: row.request_count,
    resourceCount: row.resource_count,
    sessionId: row.session_id,
    updatedAt: row.updated_at,
  };
}

function groupKnowledge(
  rows: KnowledgeRow[],
): Map<string, ArchivedRequest['knowledgeResources']> {
  const grouped = new Map<string, ArchivedRequest['knowledgeResources']>();

  for (const row of rows) {
    const resources = grouped.get(row.request_id) ?? [];
    resources.push({
      metadata:
        row.metadata_json === null
          ? null
          : (JSON.parse(row.metadata_json) as Readonly<Record<string, string>>),
      position: row.position,
      resourceId: row.resource_id,
    });
    grouped.set(row.request_id, resources);
  }

  return grouped;
}

function toRequest(
  row: RequestRow,
  knowledgeResources: ArchivedRequest['knowledgeResources'],
): ArchivedRequest {
  const completed = row.status === 'completed';

  return {
    error:
      row.error_code === null || row.error_source === null
        ? null
        : {
            code: row.error_code,
            retryable: row.error_retryable === 1,
            source: row.error_source,
          },
    finishedAt: row.finished_at,
    instructionVersion: row.instruction_version,
    knowledgeResources,
    provider: completed
      ? { model: row.provider_model, name: row.provider_name }
      : null,
    recordedAt: row.recorded_at,
    requestId: row.id,
    status: row.status,
    tokenUsage: completed
      ? {
          input: row.input_tokens,
          output: row.output_tokens,
          total: row.total_tokens,
        }
      : null,
  };
}
