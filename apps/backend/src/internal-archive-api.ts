import {
  ConversationArchiveLimitError,
  D1ConversationArchive,
  type ArchivedConversation,
  type ConversationArchiveFilters,
} from './persistence';

interface ArchiveEnvironment {
  DB: D1Database;
  EXPORT_PSEUDONYM_KEY?: string;
  INTERNAL_API_TOKEN?: string;
  REQUEST_RATE_LIMITER: RateLimit;
}

const MAX_IDENTIFIER_LENGTH = 128;
const MAX_LIST_LIMIT = 100;
const MAX_EXPORT_LIMIT = 10;
const MIN_SECRET_LENGTH = 32;
const encoder = new TextEncoder();

export async function handleInternalArchiveRequest(
  request: Request,
  env: ArchiveEnvironment,
  responseHeaders: Headers,
): Promise<Response> {
  if (!hasValidSecretConfiguration(env)) {
    return errorResponse(
      'security_configuration_invalid',
      'Request cannot be processed securely',
      503,
      responseHeaders,
    );
  }

  if (!(await isAuthorized(request, env.INTERNAL_API_TOKEN!))) {
    let attemptAllowed: boolean;

    try {
      ({ success: attemptAllowed } = await env.REQUEST_RATE_LIMITER.limit({
        key: `internal-auth:${request.headers.get('CF-Connecting-IP') ?? 'unidentified'}`,
      }));
    } catch {
      return errorResponse(
        'security_control_unavailable',
        'Request cannot be processed securely',
        503,
        responseHeaders,
        true,
      );
    }

    if (!attemptAllowed) {
      responseHeaders.set('Retry-After', '60');
      return errorResponse(
        'rate_limit_exceeded',
        'Too Many Requests',
        429,
        responseHeaders,
        true,
      );
    }

    responseHeaders.set('WWW-Authenticate', 'Bearer');
    return errorResponse(
      'authentication_required',
      'Authentication required',
      401,
      responseHeaders,
    );
  }

  try {
    const { success } = await env.REQUEST_RATE_LIMITER.limit({
      key: `internal:${request.headers.get('CF-Connecting-IP') ?? 'unidentified'}`,
    });

    if (!success) {
      responseHeaders.set('Retry-After', '60');
      return errorResponse(
        'rate_limit_exceeded',
        'Too Many Requests',
        429,
        responseHeaders,
        true,
      );
    }
  } catch {
    return errorResponse(
      'security_control_unavailable',
      'Request cannot be processed securely',
      503,
      responseHeaders,
      true,
    );
  }

  if (request.method !== 'GET') {
    responseHeaders.set('Allow', 'GET');
    return errorResponse(
      'method_not_allowed',
      'Method Not Allowed',
      405,
      responseHeaders,
    );
  }

  const url = new URL(request.url);
  const archive = new D1ConversationArchive(env.DB);

  try {
    if (url.pathname === '/internal/conversations') {
      const filters = await parseFilters(
        url.searchParams,
        MAX_LIST_LIMIT,
        env.EXPORT_PSEUDONYM_KEY!,
        'list',
      );
      const page = await archive.list(filters);

      return jsonResponse(
        {
          conversations: page.conversations,
          nextCursor:
            page.nextCursor === null
              ? null
              : await sealCursor(page.nextCursor, env.EXPORT_PSEUDONYM_KEY!),
        },
        200,
        responseHeaders,
      );
    }

    if (url.pathname === '/internal/export') {
      const format = parseExportFormat(url.searchParams);
      const filters = await parseFilters(
        url.searchParams,
        MAX_EXPORT_LIMIT,
        env.EXPORT_PSEUDONYM_KEY!,
        'export',
        ['format'],
      );
      const page = await archive.list(filters);

      if (
        page.conversations.reduce(
          (total, conversation) => total + conversation.messageCount,
          0,
        ) > 1_000 ||
        page.conversations.reduce(
          (total, conversation) => total + conversation.requestCount,
          0,
        ) > 500 ||
        page.conversations.reduce(
          (total, conversation) => total + conversation.resourceCount,
          0,
        ) > 1_000 ||
        page.conversations.reduce(
          (total, conversation) => total + conversation.payloadBytes,
          0,
        ) > 8_000_000
      ) {
        throw new ConversationArchiveLimitError();
      }

      const conversations = await Promise.all(
        page.conversations.map(({ conversationId }) =>
          archive.getById(conversationId, page.snapshotAt),
        ),
      );
      const exported = await Promise.all(
        conversations
          .filter(
            (conversation): conversation is ArchivedConversation =>
              conversation !== null,
          )
          .map((conversation) =>
            pseudonymizeConversation(conversation, env.EXPORT_PSEUDONYM_KEY!),
          ),
      );
      const nextCursor =
        page.nextCursor === null
          ? null
          : await sealCursor(page.nextCursor, env.EXPORT_PSEUDONYM_KEY!);

      responseHeaders.set(
        'Content-Disposition',
        `attachment; filename="conversations.${format === 'json' ? 'json' : 'ndjson'}"`,
      );

      if (format === 'ndjson') {
        responseHeaders.set(
          'Content-Type',
          'application/x-ndjson; charset=UTF-8',
        );
        return new Response(
          [
            JSON.stringify({
              generatedAt: new Date().toISOString(),
              nextCursor,
              type: 'metadata',
            }),
            ...exported.map((conversation) =>
              JSON.stringify({ conversation, type: 'conversation' }),
            ),
          ].join('\n') + '\n',
          { headers: responseHeaders, status: 200 },
        );
      }

      return jsonResponse(
        {
          conversations: exported,
          generatedAt: new Date().toISOString(),
          nextCursor,
        },
        200,
        responseHeaders,
      );
    }

    const match = /^\/internal\/conversations\/([^/]+)$/.exec(url.pathname);

    if (match !== null && url.search === '') {
      let conversationId: string;

      try {
        conversationId = decodeURIComponent(match[1]);
      } catch {
        throw new InvalidQueryError();
      }

      if (!isBoundedValue(conversationId)) {
        throw new InvalidQueryError();
      }

      const conversation = await archive.getById(conversationId);

      return conversation === null
        ? errorResponse('not_found', 'Not Found', 404, responseHeaders)
        : jsonResponse({ conversation }, 200, responseHeaders);
    }

    return errorResponse('not_found', 'Not Found', 404, responseHeaders);
  } catch (error) {
    if (error instanceof InvalidQueryError) {
      return errorResponse(
        'invalid_query',
        'The query parameters are invalid',
        400,
        responseHeaders,
      );
    }

    if (error instanceof ConversationArchiveLimitError) {
      return errorResponse(
        'archive_limit_exceeded',
        'The selected conversation history is too large to read safely',
        413,
        responseHeaders,
      );
    }

    return errorResponse(
      'archive_unavailable',
      'Historical conversations are temporarily unavailable',
      503,
      responseHeaders,
      true,
    );
  }
}

class InvalidQueryError extends Error {}

async function parseFilters(
  parameters: URLSearchParams,
  maximumLimit: number,
  cursorKey: string,
  scope: 'export' | 'list',
  additionalKeys: string[] = [],
): Promise<ConversationArchiveFilters> {
  const allowed = new Set([
    'cursor',
    'from',
    'instructionVersion',
    'limit',
    'model',
    'provider',
    'session',
    'to',
    ...additionalKeys,
  ]);

  for (const key of parameters.keys()) {
    if (!allowed.has(key) || parameters.getAll(key).length !== 1) {
      throw new InvalidQueryError();
    }
  }

  const limitValue = parameters.get('limit');
  const limit = limitValue === null ? maximumLimit : Number(limitValue);

  if (!Number.isInteger(limit) || limit < 1 || limit > maximumLimit) {
    throw new InvalidQueryError();
  }

  const from = parseDate(parameters.get('from'));
  const to = parseDate(parameters.get('to'));

  if (from !== undefined && to !== undefined && from >= to) {
    throw new InvalidQueryError();
  }

  const instructionVersion = parseValue(parameters.get('instructionVersion'));
  const model = parseValue(parameters.get('model'));
  const provider = parseValue(parameters.get('provider'));
  const sessionId = parseValue(parameters.get('session'));
  const filterFingerprint = await createPseudonymizer(cursorKey)(
    'filter',
    JSON.stringify({
      from,
      instructionVersion,
      model,
      provider,
      scope,
      sessionId,
      to,
    }),
  );
  const cursorValue = parameters.get('cursor');
  const cursor =
    cursorValue === null ? undefined : await openCursor(cursorValue, cursorKey);

  if (cursor !== undefined && cursor.filterFingerprint !== filterFingerprint) {
    throw new InvalidQueryError();
  }

  return {
    cursor,
    filterFingerprint,
    from,
    instructionVersion,
    limit,
    model,
    provider,
    sessionId,
    to,
  };
}

function parseExportFormat(parameters: URLSearchParams): 'json' | 'ndjson' {
  const format = parameters.get('format') ?? 'json';

  if (format !== 'json' && format !== 'ndjson') {
    throw new InvalidQueryError();
  }

  return format;
}

function parseDate(value: string | null): string | undefined {
  if (value === null) {
    return undefined;
  }

  const isoDate = /^\d{4}-\d{2}-\d{2}$/;
  const isoTimestamp =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

  if (!isoDate.test(value) && !isoTimestamp.test(value)) {
    throw new InvalidQueryError();
  }

  const [year, month, day] = value
    .slice(0, 10)
    .split('-')
    .map((part) => Number(part));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  if (month < 1 || month > 12 || day < 1 || day > daysInMonth) {
    throw new InvalidQueryError();
  }

  const timestamp = Date.parse(value);

  if (!Number.isFinite(timestamp)) {
    throw new InvalidQueryError();
  }

  return new Date(timestamp).toISOString();
}

function parseValue(value: string | null): string | undefined {
  if (value === null) {
    return undefined;
  }

  if (!isBoundedValue(value)) {
    throw new InvalidQueryError();
  }

  return value;
}

function isBoundedValue(value: string): boolean {
  return value.trim().length > 0 && value.length <= MAX_IDENTIFIER_LENGTH;
}

function hasValidSecretConfiguration(env: ArchiveEnvironment): boolean {
  return (
    (env.INTERNAL_API_TOKEN?.length ?? 0) >= MIN_SECRET_LENGTH &&
    (env.EXPORT_PSEUDONYM_KEY?.length ?? 0) >= MIN_SECRET_LENGTH
  );
}

async function isAuthorized(
  request: Request,
  expected: string,
): Promise<boolean> {
  const authorization = request.headers.get('Authorization');
  const supplied = authorization?.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length)
    : '';
  const [suppliedDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(supplied)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  const left = new Uint8Array(suppliedDigest);
  const right = new Uint8Array(expectedDigest);
  let difference = 0;

  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index] ^ right[index];
  }

  return difference === 0 && supplied.length === expected.length;
}

async function pseudonymizeConversation(
  conversation: ArchivedConversation,
  secret: string,
): Promise<unknown> {
  const pseudonym = createPseudonymizer(secret);

  return {
    conversationPseudonym: await pseudonym(
      'conversation',
      conversation.conversationId,
    ),
    createdAt: conversation.createdAt,
    messages: await Promise.all(
      conversation.messages.map(async (message) => ({
        content: message.content,
        recordedAt: message.recordedAt,
        requestPseudonym:
          message.requestId === null
            ? null
            : await pseudonym('request', message.requestId),
        role: message.role,
        sequence: message.sequence,
      })),
    ),
    provider: conversation.provider,
    requests: await Promise.all(
      conversation.requests.map(async (request) => ({
        error: request.error,
        finishedAt: request.finishedAt,
        instructionVersion: request.instructionVersion,
        knowledgeResources: await Promise.all(
          request.knowledgeResources.map(async (resource) => ({
            metadata: resource.metadata,
            position: resource.position,
            resourcePseudonym: await pseudonym('resource', resource.resourceId),
          })),
        ),
        provider: request.provider,
        recordedAt: request.recordedAt,
        requestPseudonym: await pseudonym('request', request.requestId),
        status: request.status,
        tokenUsage: request.tokenUsage,
      })),
    ),
    sessionPseudonym: await pseudonym('session', conversation.sessionId),
    updatedAt: conversation.updatedAt,
  };
}

function createPseudonymizer(secret: string) {
  const key = crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { hash: 'SHA-256', name: 'HMAC' },
    false,
    ['sign'],
  );

  return async (scope: string, value: string): Promise<string> => {
    const signature = await crypto.subtle.sign(
      'HMAC',
      await key,
      encoder.encode(`${scope}:${value}`),
    );

    return toBase64Url(new Uint8Array(signature));
  };
}

async function sealCursor(
  cursor: {
    createdAt: string;
    filterFingerprint: string;
    id: string;
    snapshotAt: string;
  },
  secret: string,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { iv, name: 'AES-GCM' },
    await getCursorKey(secret),
    encoder.encode(JSON.stringify(cursor)),
  );
  const sealed = new Uint8Array(iv.length + ciphertext.byteLength);
  sealed.set(iv);
  sealed.set(new Uint8Array(ciphertext), iv.length);

  return toBase64Url(sealed);
}

async function openCursor(
  value: string,
  secret: string,
): Promise<{
  createdAt: string;
  filterFingerprint: string;
  id: string;
  snapshotAt: string;
}> {
  try {
    const sealed = fromBase64Url(value);
    const plaintext = await crypto.subtle.decrypt(
      { iv: sealed.slice(0, 12), name: 'AES-GCM' },
      await getCursorKey(secret),
      sealed.slice(12),
    );
    const cursor = JSON.parse(new TextDecoder().decode(plaintext)) as {
      createdAt?: unknown;
      filterFingerprint?: unknown;
      id?: unknown;
      snapshotAt?: unknown;
    };

    if (
      typeof cursor.createdAt !== 'string' ||
      !Number.isFinite(Date.parse(cursor.createdAt)) ||
      typeof cursor.filterFingerprint !== 'string' ||
      cursor.filterFingerprint.length !== 43 ||
      typeof cursor.id !== 'string' ||
      !isBoundedValue(cursor.id) ||
      typeof cursor.snapshotAt !== 'string' ||
      !Number.isFinite(Date.parse(cursor.snapshotAt))
    ) {
      throw new InvalidQueryError();
    }

    return {
      createdAt: cursor.createdAt,
      filterFingerprint: cursor.filterFingerprint,
      id: cursor.id,
      snapshotAt: cursor.snapshotAt,
    };
  } catch {
    throw new InvalidQueryError();
  }
}

async function getCursorKey(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`cursor:${secret}`),
  );

  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, [
    'decrypt',
    'encrypt',
  ]);
}

function toBase64Url(value: Uint8Array): string {
  return btoa(String.fromCharCode(...value))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function fromBase64Url(value: string): Uint8Array {
  const normalized = value.replaceAll('-', '+').replaceAll('_', '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
}

function jsonResponse(
  body: unknown,
  status: number,
  headers: Headers,
): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Content-Type', 'application/json; charset=UTF-8');
  return Response.json(body, { headers: responseHeaders, status });
}

function errorResponse(
  code: string,
  message: string,
  status: number,
  headers: Headers,
  retryable = false,
): Response {
  return jsonResponse({ error: { code, message, retryable } }, status, headers);
}
