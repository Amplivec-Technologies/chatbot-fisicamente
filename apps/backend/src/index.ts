import {
  AIProviderError,
  ConversationPersistenceError,
  ConversationProviderConflictError,
  ConversationRequestConflictError,
  ConversationService,
  MAX_CONTEXT_INPUT_MESSAGES,
  MAX_CONTEXT_MESSAGE_LENGTH,
  MAX_REQUEST_MESSAGE_LENGTH,
  type AIProvider,
  type ConversationRequest,
  type ConversationResponse,
  type ProviderMetadata,
} from './conversation';
import {
  createAIProvider,
  DEFAULT_PROVIDER,
  listProviders,
  type ProviderEnvironment,
} from './providers/provider-selector';
import { FISICAMENTE_INSTRUCTIONS } from './configuration/fisicamente';
import { D1ConversationRepository } from './persistence';
import { handleInternalArchiveRequest } from './internal-archive-api';
import { consumeProviderAllowance } from './security/provider-usage-limiter';

export { ProviderUsageLimiter } from './security/provider-usage-limiter';

declare const DEPLOYED_SOURCE_REVISION: string | undefined;

export interface Env extends ProviderEnvironment {
  ALLOWED_ORIGIN?: string;
  DB: D1Database;
  EXPORT_PSEUDONYM_KEY?: string;
  INTERNAL_API_TOKEN?: string;
  PROVIDER_USAGE_LIMITER: DurableObjectNamespace;
  REQUEST_RATE_LIMITER: RateLimit;
}

export interface ConversationProcessor {
  process(request: ConversationRequest): Promise<ConversationResponse>;
}

const MAX_IDENTIFIER_LENGTH = 128;
const MAX_REQUEST_BODY_BYTES = 65_536;
const RATE_LIMIT_RETRY_SECONDS = 60;
const SOURCE_REPOSITORY_URL =
  'https://github.com/Amplivec-Technologies/chatbot-fisicamente';

function getResponseHeaders(request: Request, env: Env): Headers {
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  });
  const origin = request.headers.get('Origin');

  if (origin !== null && getAllowedOrigins(env).includes(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
  }

  return headers;
}

function createJsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Headers,
): Response {
  const headers = new Headers(corsHeaders);
  headers.set('Content-Type', 'application/json; charset=UTF-8');

  return Response.json(body, { headers, status });
}

function createErrorResponse(
  code: string,
  message: string,
  status: number,
  corsHeaders: Headers,
  retryable = false,
): Response {
  return createJsonResponse(
    { error: { code, message, retryable } },
    status,
    corsHeaders,
  );
}

export async function handleRequest(
  request: Request,
  env: Env,
  processor?: ConversationProcessor,
): Promise<Response> {
  const responseHeaders = getResponseHeaders(request, env);
  const url = new URL(request.url);

  if (url.pathname === '/source' && request.method === 'GET') {
    let sourceUrl = SOURCE_REPOSITORY_URL;

    if (
      typeof DEPLOYED_SOURCE_REVISION === 'string' &&
      /^[0-9a-f]{40}$/.test(DEPLOYED_SOURCE_REVISION)
    ) {
      sourceUrl += `/tree/${DEPLOYED_SOURCE_REVISION}`;
    }

    responseHeaders.set('Location', sourceUrl);
    return new Response(null, { headers: responseHeaders, status: 302 });
  }

  if (url.pathname === '/health') {
    responseHeaders.delete('Access-Control-Allow-Origin');
    responseHeaders.delete('Vary');
    return handleHealthRequest(request, env, responseHeaders);
  }

  if (url.pathname === '/internal' || url.pathname.startsWith('/internal/')) {
    responseHeaders.delete('Access-Control-Allow-Origin');
    responseHeaders.delete('Vary');
    return handleInternalArchiveRequest(request, env, responseHeaders);
  }

  if (getAllowedOrigins(env).length === 0) {
    return createErrorResponse(
      'security_configuration_invalid',
      'Request cannot be processed securely',
      503,
      responseHeaders,
    );
  }

  if (url.pathname === '/providers' && request.method === 'GET') {
    if (!isOriginAllowed(request, env)) {
      return createErrorResponse(
        'origin_forbidden',
        'Origin Not Allowed',
        403,
        responseHeaders,
      );
    }

    return createJsonResponse(
      { defaultProvider: DEFAULT_PROVIDER, providers: listProviders(env) },
      200,
      responseHeaders,
    );
  }

  try {
    const { success } = await env.REQUEST_RATE_LIMITER.limit({
      key: getVisitorKey(request),
    });

    if (!success) {
      responseHeaders.set('Retry-After', RATE_LIMIT_RETRY_SECONDS.toString());

      return createErrorResponse(
        'rate_limit_exceeded',
        'Too Many Requests',
        429,
        responseHeaders,
        true,
      );
    }
  } catch {
    return createErrorResponse(
      'security_control_unavailable',
      'Request cannot be processed securely',
      503,
      responseHeaders,
      true,
    );
  }

  if (url.pathname !== '/') {
    return createErrorResponse('not_found', 'Not Found', 404, responseHeaders);
  }

  if (request.method === 'OPTIONS') {
    if (!isOriginAllowed(request, env)) {
      return createErrorResponse(
        'origin_forbidden',
        'Origin Not Allowed',
        403,
        responseHeaders,
      );
    }

    responseHeaders.set('Access-Control-Allow-Headers', 'Content-Type');
    responseHeaders.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    responseHeaders.set('Access-Control-Max-Age', '86400');

    return new Response(null, { headers: responseHeaders, status: 204 });
  }

  if (request.method !== 'POST') {
    responseHeaders.set('Allow', 'POST, OPTIONS');

    return createErrorResponse(
      'method_not_allowed',
      'Method Not Allowed',
      405,
      responseHeaders,
    );
  }

  if (!isOriginAllowed(request, env)) {
    return createErrorResponse(
      'origin_forbidden',
      'Origin Not Allowed',
      403,
      responseHeaders,
    );
  }

  const contentType = request.headers.get('Content-Type');
  const mediaType = contentType?.split(';', 1)[0].trim().toLowerCase();

  if (mediaType !== 'application/json') {
    return createErrorResponse(
      'unsupported_media_type',
      'Content-Type must be application/json',
      415,
      responseHeaders,
    );
  }

  const contentLength = Number(request.headers.get('Content-Length'));

  if (
    Number.isFinite(contentLength) &&
    contentLength > MAX_REQUEST_BODY_BYTES
  ) {
    return createErrorResponse(
      'payload_too_large',
      'Request body is too large',
      413,
      responseHeaders,
    );
  }

  let body: unknown;

  try {
    const bodyText = await readRequestBody(request);

    if (bodyText === null) {
      return createErrorResponse(
        'payload_too_large',
        'Request body is too large',
        413,
        responseHeaders,
      );
    }

    body = JSON.parse(bodyText);
  } catch {
    return createErrorResponse(
      'invalid_json',
      'Invalid JSON',
      400,
      responseHeaders,
    );
  }

  if (!isConversationRequest(body)) {
    return createErrorResponse(
      'invalid_request',
      'The request does not match the conversation contract',
      400,
      responseHeaders,
    );
  }

  const conversationProcessor = processor ?? createConversationProcessor(env);

  try {
    const response = await conversationProcessor.process(body);

    return createJsonResponse(response, 200, responseHeaders);
  } catch (error) {
    if (error instanceof ProviderUsageControlError) {
      if (error.reason === 'exceeded') {
        responseHeaders.set('Retry-After', RATE_LIMIT_RETRY_SECONDS.toString());

        return createErrorResponse(
          'provider_usage_limit_exceeded',
          'Provider usage limit exceeded',
          429,
          responseHeaders,
          true,
        );
      }

      return createErrorResponse(
        'security_control_unavailable',
        'Request cannot be processed securely',
        503,
        responseHeaders,
        true,
      );
    }

    if (error instanceof ConversationPersistenceError) {
      return createErrorResponse(
        'persistence_unavailable',
        'The request could not be stored safely',
        503,
        responseHeaders,
        true,
      );
    }

    if (error instanceof ConversationProviderConflictError) {
      return createErrorResponse(
        'conversation_provider_conflict',
        error.message,
        409,
        responseHeaders,
      );
    }

    if (error instanceof ProviderSelectionError) {
      return createErrorResponse(
        'provider_selection_unavailable',
        error.message,
        422,
        responseHeaders,
      );
    }

    if (error instanceof ConversationRequestConflictError) {
      return createErrorResponse(
        'request_already_processed',
        'The request identifier has already been used',
        409,
        responseHeaders,
        error.status === 'processing',
      );
    }

    if (error instanceof AIProviderError) {
      logProviderError(error);
      return createProviderErrorResponse(error, responseHeaders);
    }

    return createErrorResponse(
      'conversation_failed',
      'The conversation could not be processed',
      500,
      responseHeaders,
    );
  }
}

function logProviderError(error: AIProviderError): void {
  console.error({
    cause: getSanitizedErrorCause(error.cause),
    code: error.code,
    event: 'ai_provider_error',
    message: getSanitizedProviderErrorMessage(error),
    provider: error.provider,
    status: error.status ?? null,
  });
}

function getSanitizedProviderErrorMessage(error: AIProviderError): string {
  if (
    typeof error.cause === 'object' &&
    error.cause !== null &&
    (error.cause as { name?: unknown }).name === 'ProviderHttpError'
  ) {
    return 'The AI provider rejected the request';
  }

  return sanitizeDiagnosticMessage(error.message);
}

function getSanitizedErrorCause(cause: unknown): Record<string, string> | null {
  if (cause instanceof Error) {
    return {
      message: sanitizeDiagnosticMessage(cause.message),
      name: sanitizeDiagnosticIdentifier(cause.name),
    };
  }

  if (typeof cause !== 'object' || cause === null) {
    return cause === undefined
      ? null
      : { name: sanitizeDiagnosticIdentifier(typeof cause) };
  }

  const candidate = cause as {
    code?: unknown;
    name?: unknown;
    type?: unknown;
  };
  const details: Record<string, string> = {
    name: sanitizeDiagnosticIdentifier(candidate.name),
  };

  if (typeof candidate.code === 'string') {
    details.code = sanitizeDiagnosticIdentifier(candidate.code);
  }

  if (typeof candidate.type === 'string') {
    details.type = sanitizeDiagnosticIdentifier(candidate.type);
  }

  return details;
}

function sanitizeDiagnosticIdentifier(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_.:-]{1,100}$/.test(value)) {
    return 'unknown';
  }

  return value;
}

function sanitizeDiagnosticMessage(value: string): string {
  return value
    .replace(/(Bearer\s+)[^\s]+/gi, '$1[redacted]')
    .replace(/\b(?:gsk|sk)-[a-zA-Z0-9_-]+\b/g, '[redacted]')
    .slice(0, 256);
}

async function handleHealthRequest(
  request: Request,
  env: Env,
  responseHeaders: Headers,
): Promise<Response> {
  if (request.method !== 'GET') {
    responseHeaders.set('Allow', 'GET');
    return createErrorResponse(
      'method_not_allowed',
      'Method Not Allowed',
      405,
      responseHeaders,
    );
  }

  try {
    await env.DB.prepare('SELECT 1').first();
    return createJsonResponse({ status: 'ok' }, 200, responseHeaders);
  } catch {
    return createJsonResponse({ status: 'unavailable' }, 503, responseHeaders);
  }
}

function createProviderErrorResponse(
  error: AIProviderError,
  responseHeaders: Headers,
): Response {
  switch (error.code) {
    case 'rate_limit':
      responseHeaders.set('Retry-After', RATE_LIMIT_RETRY_SECONDS.toString());
      return createErrorResponse(
        'provider_rate_limit',
        'The provider is receiving too many requests',
        429,
        responseHeaders,
        true,
      );
    case 'quota_exceeded':
      return createErrorResponse(
        'provider_quota_exceeded',
        'The provider quota was exhausted',
        429,
        responseHeaders,
      );
    case 'timeout':
      return createErrorResponse(
        'provider_timeout',
        'The provider took too long to respond',
        504,
        responseHeaders,
        true,
      );
    case 'network':
    case 'unavailable':
      return createErrorResponse(
        'provider_unavailable',
        'The provider is temporarily unavailable',
        503,
        responseHeaders,
        true,
      );
    case 'unexpected_response':
      return createErrorResponse(
        'provider_response_invalid',
        'The provider returned an invalid response',
        502,
        responseHeaders,
      );
    case 'authentication':
      return createErrorResponse(
        'provider_authentication_failed',
        'The provider could not authenticate the service',
        502,
        responseHeaders,
      );
    case 'invalid_request':
      return createErrorResponse(
        'provider_request_rejected',
        'The provider rejected the generated request',
        502,
        responseHeaders,
      );
  }
}

class ProviderSelectionError extends Error {
  constructor() {
    super(
      'The selected provider and model are not available for new conversations',
    );
    this.name = 'ProviderSelectionError';
  }
}

function createConversationProcessor(env: Env): ConversationProcessor {
  return new ConversationService({
    instructions: FISICAMENTE_INSTRUCTIONS,
    repository: new D1ConversationRepository(env.DB),
    routing: {
      select(requested) {
        const name = requested?.name ?? DEFAULT_PROVIDER;
        const configured = listProviders(env).find(
          (provider) => provider.name === name,
        );
        const model = configured?.model;

        if (
          model == null ||
          (requested !== undefined && requested.model !== model)
        ) {
          throw new ProviderSelectionError();
        }

        const selected = { model, name };

        try {
          createAIProvider(env, fetch, selected);
        } catch {
          throw new ProviderSelectionError();
        }

        return selected;
      },
      create(selection) {
        let provider: AIProvider;

        try {
          provider = createAIProvider(env, fetch, selection);
        } catch {
          throw new AIProviderError(
            'unavailable',
            'The selected provider is not configured',
            {
              provider: selection.name,
              retryable: true,
            },
          );
        }

        return createRateLimitedProvider(provider, env, selection.name);
      },
    },
  });
}

class ProviderUsageControlError extends AIProviderError {
  readonly reason: 'exceeded' | 'unavailable';

  constructor(reason: 'exceeded' | 'unavailable') {
    super(
      reason === 'exceeded' ? 'rate_limit' : 'unavailable',
      'Provider usage control rejected the request',
      {
        provider: 'provider_usage_control',
        retryable: true,
      },
    );
    this.name = 'ProviderUsageControlError';
    this.reason = reason;
  }
}

function createRateLimitedProvider(
  provider: AIProvider,
  env: Env,
  name: string,
): AIProvider {
  return {
    async generate(request) {
      let success: boolean;

      try {
        success = await consumeProviderAllowance(
          env.PROVIDER_USAGE_LIMITER,
          name,
        );
      } catch {
        throw new ProviderUsageControlError('unavailable');
      }

      if (!success) {
        throw new ProviderUsageControlError('exceeded');
      }

      return provider.generate(request);
    },
  };
}

function isConversationRequest(value: unknown): value is ConversationRequest {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const request = value as Partial<ConversationRequest>;

  return (
    hasOnlyKeys(value, [
      'context',
      'conversationId',
      'message',
      'provider',
      'requestId',
      'sessionId',
    ]) &&
    isNonEmptyString(request.conversationId) &&
    request.conversationId.length <= MAX_IDENTIFIER_LENGTH &&
    isNonEmptyString(request.message) &&
    request.message.length <= MAX_REQUEST_MESSAGE_LENGTH &&
    isNonEmptyString(request.requestId) &&
    request.requestId.length <= MAX_IDENTIFIER_LENGTH &&
    isNonEmptyString(request.sessionId) &&
    request.sessionId.length <= MAX_IDENTIFIER_LENGTH &&
    (request.provider === undefined || isProviderSelection(request.provider)) &&
    (request.context === undefined ||
      isConversationContext(
        request.context,
        request.conversationId,
        request.sessionId,
      ))
  );
}

function isProviderSelection(value: unknown): value is ProviderMetadata {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const provider = value as Partial<ProviderMetadata>;

  return (
    hasOnlyKeys(value, ['name', 'model']) &&
    isNonEmptyString(provider.name) &&
    provider.name.length <= MAX_IDENTIFIER_LENGTH &&
    isNonEmptyString(provider.model) &&
    provider.model.length <= MAX_IDENTIFIER_LENGTH
  );
}

function isConversationContext(
  value: unknown,
  conversationId: string,
  sessionId: string,
): value is NonNullable<ConversationRequest['context']> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const context = value as {
    conversationId?: unknown;
    messages?: unknown;
    sessionId?: unknown;
  };
  const messages = context.messages;

  return (
    hasOnlyKeys(value, ['conversationId', 'messages', 'sessionId']) &&
    context.conversationId === conversationId &&
    context.sessionId === sessionId &&
    Array.isArray(messages) &&
    messages.length <= MAX_CONTEXT_INPUT_MESSAGES &&
    messages.every(
      (message: unknown) =>
        typeof message === 'object' &&
        message !== null &&
        hasOnlyKeys(message, ['content', 'role']) &&
        isNonEmptyString((message as { content?: unknown }).content) &&
        (message as { content: string }).content.length <=
          MAX_CONTEXT_MESSAGE_LENGTH &&
        ((message as { role?: unknown }).role === 'assistant' ||
          (message as { role?: unknown }).role === 'user'),
    )
  );
}

function getAllowedOrigins(env: Env): string[] {
  return (env.ALLOWED_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0 && origin !== '*');
}

function isOriginAllowed(request: Request, env: Env): boolean {
  const origin = request.headers.get('Origin');

  return origin === null || getAllowedOrigins(env).includes(origin);
}

function getVisitorKey(request: Request): string {
  return `visitor:${request.headers.get('CF-Connecting-IP') ?? 'unidentified'}`;
}

function hasOnlyKeys(value: object, allowedKeys: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowedKeys.includes(key));
}

async function readRequestBody(request: Request): Promise<string | null> {
  if (request.body === null) {
    return '';
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let body = '';
  let byteLength = 0;

  while (true) {
    const { done, value } = await reader.read();

    if (done) {
      return body + decoder.decode();
    }

    byteLength += value.byteLength;

    if (byteLength > MAX_REQUEST_BODY_BYTES) {
      await reader.cancel();

      return null;
    }

    body += decoder.decode(value, { stream: true });
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env);
  },
} satisfies ExportedHandler<Env>;
