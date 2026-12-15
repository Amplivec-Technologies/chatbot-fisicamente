import {
  ConversationService,
  type ConversationRequest,
  type ConversationResponse,
} from './conversation';
import { GroqProvider } from './providers/groq-provider';

export interface Env {
  ALLOWED_ORIGIN: string;
  GROQ_API_KEY: string;
  GROQ_MAX_COMPLETION_TOKENS?: string;
  GROQ_MODEL: string;
  GROQ_TEMPERATURE?: string;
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
    provider: new GroqProvider({
      apiKey: env.GROQ_API_KEY,
      maxCompletionTokens: parseOptionalInteger(
        env.GROQ_MAX_COMPLETION_TOKENS,
        'GROQ_MAX_COMPLETION_TOKENS',
      ),
      model: env.GROQ_MODEL,
      temperature: parseOptionalNumber(
        env.GROQ_TEMPERATURE,
        'GROQ_TEMPERATURE',
      ),
    }),
  });
}

function parseOptionalInteger(
  value: string | undefined,
  name: string,
): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed)) {
    throw new TypeError(`${name} must be an integer`);
  }

  return parsed;
}

function parseOptionalNumber(
  value: string | undefined,
  name: string,
): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed)) {
    throw new TypeError(`${name} must be a number`);
  }

  return parsed;
}

function isConversationRequest(value: unknown): value is ConversationRequest {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const request = value as Partial<ConversationRequest>;

  return (
    isNonEmptyString(request.conversationId) &&
    isNonEmptyString(request.message) &&
    isNonEmptyString(request.requestId) &&
    isNonEmptyString(request.sessionId) &&
    (request.context === undefined || isConversationContext(request.context))
  );
}

function isConversationContext(
  value: unknown,
): value is NonNullable<ConversationRequest['context']> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const messages = (value as { messages?: unknown }).messages;

  return (
    Array.isArray(messages) &&
    messages.every(
      (message: unknown) =>
        typeof message === 'object' &&
        message !== null &&
        isNonEmptyString((message as { content?: unknown }).content) &&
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
