import {
  ConversationService,
  MAX_CONTEXT_INPUT_MESSAGES,
  MAX_CONTEXT_MESSAGE_LENGTH,
  MAX_REQUEST_MESSAGE_LENGTH,
  type ConversationRequest,
  type ConversationResponse,
} from './conversation';
import {
  createAIProvider,
  type ProviderEnvironment,
} from './providers/provider-selector';

export interface Env extends ProviderEnvironment {
  ALLOWED_ORIGIN: string;
}

export interface ConversationProcessor {
  process(request: ConversationRequest): Promise<ConversationResponse>;
}

function getCorsHeaders(request: Request, env: Env): Headers {
  const headers = new Headers();
  const origin = request.headers.get('Origin');

  if (env.ALLOWED_ORIGIN === '*') {
    headers.set('Access-Control-Allow-Origin', '*');
  } else if (origin === env.ALLOWED_ORIGIN) {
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
): Response {
  return createJsonResponse({ error: { code, message } }, status, corsHeaders);
}

export async function handleRequest(
  request: Request,
  env: Env,
  processor?: ConversationProcessor,
): Promise<Response> {
  const corsHeaders = getCorsHeaders(request, env);
  const url = new URL(request.url);

  if (url.pathname !== '/') {
    return createErrorResponse('not_found', 'Not Found', 404, corsHeaders);
  }

  if (request.method === 'OPTIONS') {
    corsHeaders.set('Access-Control-Allow-Headers', 'Content-Type');
    corsHeaders.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    corsHeaders.set('Access-Control-Max-Age', '86400');

    return new Response(null, { headers: corsHeaders, status: 204 });
  }

  if (request.method !== 'POST') {
    corsHeaders.set('Allow', 'POST, OPTIONS');

    return createErrorResponse(
      'method_not_allowed',
      'Method Not Allowed',
      405,
      corsHeaders,
    );
  }

  const contentType = request.headers.get('Content-Type');
  const mediaType = contentType?.split(';', 1)[0].trim().toLowerCase();

  if (mediaType !== 'application/json') {
    return createErrorResponse(
      'unsupported_media_type',
      'Content-Type must be application/json',
      415,
      corsHeaders,
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return createErrorResponse(
      'invalid_json',
      'Invalid JSON',
      400,
      corsHeaders,
    );
  }

  if (!isConversationRequest(body)) {
    return createErrorResponse(
      'invalid_request',
      'The request does not match the conversation contract',
      400,
      corsHeaders,
    );
  }

  try {
    const response = await (
      processor ?? createConversationProcessor(env)
    ).process(body);

    return createJsonResponse(response, 200, corsHeaders);
  } catch {
    return createErrorResponse(
      'conversation_failed',
      'The conversation could not be processed',
      500,
      corsHeaders,
    );
  }
}

function createConversationProcessor(env: Env): ConversationProcessor {
  return new ConversationService({
    instructions: {
      content: 'Respondé las consultas del chatbot de Fisicamente.',
      version: 'v1',
    },
    provider: createAIProvider(env),
  });
}

function isConversationRequest(value: unknown): value is ConversationRequest {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const request = value as Partial<ConversationRequest>;

  return (
    isNonEmptyString(request.conversationId) &&
    isNonEmptyString(request.message) &&
    request.message.length <= MAX_REQUEST_MESSAGE_LENGTH &&
    isNonEmptyString(request.requestId) &&
    isNonEmptyString(request.sessionId) &&
    (request.context === undefined ||
      isConversationContext(
        request.context,
        request.conversationId,
        request.sessionId,
      ))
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
    context.conversationId === conversationId &&
    context.sessionId === sessionId &&
    Array.isArray(messages) &&
    messages.length <= MAX_CONTEXT_INPUT_MESSAGES &&
    messages.every(
      (message: unknown) =>
        typeof message === 'object' &&
        message !== null &&
        isNonEmptyString((message as { content?: unknown }).content) &&
        (message as { content: string }).content.length <=
          MAX_CONTEXT_MESSAGE_LENGTH &&
        ((message as { role?: unknown }).role === 'assistant' ||
          (message as { role?: unknown }).role === 'user'),
    )
  );
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env);
  },
} satisfies ExportedHandler<Env>;
