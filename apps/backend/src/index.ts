export interface Env {
  ALLOWED_ORIGIN: string;
}

const RESPONSE_TEXT = 'Hola Pepito';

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

function createResponse(
  body: BodyInit | null,
  status: number,
  corsHeaders: Headers,
): Response {
  const headers = new Headers(corsHeaders);
  headers.set('Content-Type', 'text/plain; charset=UTF-8');

  return new Response(body, { headers, status });
}

export async function handleRequest(
  request: Request,
  env: Env,
): Promise<Response> {
  const corsHeaders = getCorsHeaders(request, env);
  const url = new URL(request.url);

  if (url.pathname !== '/') {
    return createResponse('Not Found', 404, corsHeaders);
  }

  if (request.method === 'OPTIONS') {
    corsHeaders.set('Access-Control-Allow-Headers', 'Content-Type');
    corsHeaders.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    corsHeaders.set('Access-Control-Max-Age', '86400');

    return new Response(null, { headers: corsHeaders, status: 204 });
  }

  if (request.method !== 'POST') {
    corsHeaders.set('Allow', 'POST, OPTIONS');

    return createResponse('Method Not Allowed', 405, corsHeaders);
  }

  const contentType = request.headers.get('Content-Type');
  const mediaType = contentType?.split(';', 1)[0].trim().toLowerCase();

  if (mediaType !== 'application/json') {
    return createResponse(
      'Content-Type must be application/json',
      415,
      corsHeaders,
    );
  }

  try {
    await request.json();
  } catch {
    return createResponse('Invalid JSON', 400, corsHeaders);
  }

  return createResponse(RESPONSE_TEXT, 200, corsHeaders);
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env);
  },
} satisfies ExportedHandler<Env>;
