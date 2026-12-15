import { afterEach, describe, expect, it, vi } from 'vitest';

import { handleRequest, type ConversationProcessor, type Env } from './index';

const env: Env = {
  ALLOWED_ORIGIN: 'http://localhost:5173',
  GROQ_API_KEY: 'test-api-key',
  GROQ_MODEL: 'test-model',
};
const conversationRequest = {
  conversationId: 'conversation-1',
  message: 'Hello',
  requestId: 'request-1',
  sessionId: 'session-1',
};
const conversationResponse = {
  conversationId: conversationRequest.conversationId,
  message: { content: 'Respuesta del servicio', role: 'assistant' as const },
  metadata: {
    instructionVersion: 'v1',
    provider: { model: 'test-model', name: 'test-provider' },
    tokenUsage: { input: 1, output: 2, total: 3 },
  },
  requestId: conversationRequest.requestId,
  sessionId: conversationRequest.sessionId,
};

function createProcessor(): ConversationProcessor {
  return { process: vi.fn().mockResolvedValue(conversationResponse) };
}

describe('handleRequest', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('passes a valid JSON POST request to the conversation service', async () => {
    const processor = createProcessor();
    const request = new Request('https://api.example.com/', {
      body: JSON.stringify(conversationRequest),
      headers: {
        'Content-Type': 'application/json',
        Origin: env.ALLOWED_ORIGIN,
      },
      method: 'POST',
    });

    const response = await handleRequest(request, env, processor);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(conversationResponse);
    expect(processor.process).toHaveBeenCalledWith(conversationRequest);
    expect(response.headers.get('Content-Type')).toContain('application/json');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(
      env.ALLOWED_ORIGIN,
    );
  });

  it('handles CORS preflight requests', async () => {
    const request = new Request('https://api.example.com/', {
      headers: { Origin: env.ALLOWED_ORIGIN },
      method: 'OPTIONS',
    });

    const response = await handleRequest(request, env);

    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Methods')).toBe(
      'POST, OPTIONS',
    );
    expect(response.headers.get('Access-Control-Allow-Headers')).toBe(
      'Content-Type',
    );
  });

  it('rejects malformed JSON with a JSON error', async () => {
    const request = new Request('https://api.example.com/', {
      body: '{',
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    });

    const response = await handleRequest(request, env);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: 'invalid_json', message: 'Invalid JSON' },
    });
  });

  it('rejects requests that do not match the HTTP contract', async () => {
    const request = new Request('https://api.example.com/', {
      body: JSON.stringify({ message: 'Hello' }),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    });

    const response = await handleRequest(request, env, createProcessor());

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { code: 'invalid_request' },
    });
  });

  it('rejects empty required values before invoking the service', async () => {
    const processor = createProcessor();
    const request = new Request('https://api.example.com/', {
      body: JSON.stringify({ ...conversationRequest, message: '  ' }),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    });

    const response = await handleRequest(request, env, processor);

    expect(response.status).toBe(400);
    expect(processor.process).not.toHaveBeenCalled();
  });

  it('requires a JSON content type', async () => {
    const request = new Request('https://api.example.com/', {
      body: 'Hello',
      headers: { 'Content-Type': 'text/plain' },
      method: 'POST',
    });

    const response = await handleRequest(request, env);

    expect(response.status).toBe(415);
  });

  it('rejects unsupported methods', async () => {
    const response = await handleRequest(
      new Request('https://api.example.com/'),
      env,
    );

    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('POST, OPTIONS');
  });

  it('does not expose unexpected service errors', async () => {
    const processor: ConversationProcessor = {
      process: vi.fn().mockRejectedValue(new Error('provider secret')),
    };
    const request = new Request('https://api.example.com/', {
      body: JSON.stringify(conversationRequest),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    });

    const response = await handleRequest(request, env, processor);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: {
        code: 'conversation_failed',
        message: 'The conversation could not be processed',
      },
    });
  });

  it('processes a request through the configured Groq provider', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        choices: [
          {
            message: {
              content: 'Respuesta generada por Groq',
              role: 'assistant',
            },
          },
        ],
        model: env.GROQ_MODEL,
        usage: {
          completion_tokens: 5,
          prompt_tokens: 10,
          total_tokens: 15,
        },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const request = new Request('https://api.example.com/', {
      body: JSON.stringify(conversationRequest),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    });

    const response = await handleRequest(request, env);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      message: { content: 'Respuesta generada por Groq', role: 'assistant' },
      metadata: {
        provider: { model: env.GROQ_MODEL, name: 'groq' },
        tokenUsage: { input: 10, output: 5, total: 15 },
      },
    });
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
