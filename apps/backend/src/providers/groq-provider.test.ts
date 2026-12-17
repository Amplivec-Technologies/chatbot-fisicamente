import { describe, expect, it, vi } from 'vitest';

import { AIProviderError, type AIGenerationRequest } from '../conversation';
import { GroqProvider } from './groq-provider';

const generationRequest: AIGenerationRequest = {
  conversationId: 'conversation-1',
  instructions: {
    content: 'Respondé como docente de física.',
    version: 'v1',
  },
  knowledge: [
    {
      content: 'La aceleración gravitatoria terrestre es cercana a 9,8 m/s².',
      id: 'gravity-note',
    },
  ],
  messages: [
    { content: 'Quiero estudiar gravedad.', role: 'assistant' },
    { content: '¿Qué es la aceleración gravitatoria?', role: 'user' },
  ],
  requestId: 'request-1',
  sessionId: 'session-1',
};

describe('GroqProvider', () => {
  it('transforms the generation request and normalizes the Groq response', async () => {
    const fetchMock = vi.fn<typeof fetch>(function (this: unknown) {
      if (this !== globalThis) {
        return Promise.reject(new TypeError('Illegal invocation'));
      }

      return Promise.resolve(
        Response.json({
          choices: [
            {
              message: {
                content: 'Es la aceleración producida por la gravedad.',
                role: 'assistant',
              },
            },
          ],
          model: 'llama-3.3-70b-versatile',
          usage: {
            completion_tokens: 9,
            prompt_tokens: 31,
            total_tokens: 40,
          },
        }),
      );
    });
    const provider = new GroqProvider(
      {
        apiKey: 'secret-key',
        maxCompletionTokens: 512,
        model: 'llama-3.3-70b-versatile',
        temperature: 0.2,
      },
      fetchMock,
    );

    await expect(provider.generate(generationRequest)).resolves.toEqual({
      content: 'Es la aceleración producida por la gravedad.',
      provider: { model: 'llama-3.3-70b-versatile', name: 'groq' },
      tokenUsage: { input: 31, output: 9, total: 40 },
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(init).toMatchObject({
      headers: {
        Authorization: 'Bearer secret-key',
        'Content-Type': 'application/json',
      },
      method: 'POST',
    });
    expect(JSON.parse(init!.body as string)).toEqual({
      max_completion_tokens: 512,
      messages: [
        {
          content:
            'Respondé como docente de física.\n\nContexto de referencia:\n[gravity-note]\nLa aceleración gravitatoria terrestre es cercana a 9,8 m/s².',
          role: 'system',
        },
        { content: 'Quiero estudiar gravedad.', role: 'assistant' },
        { content: '¿Qué es la aceleración gravitatoria?', role: 'user' },
      ],
      model: 'llama-3.3-70b-versatile',
      temperature: 0.2,
    });
  });

  it.each([
    [401, 'authentication', false],
    [400, 'invalid_request', false],
    [429, 'rate_limit', true],
    [503, 'unavailable', true],
  ] as const)(
    'maps status %i to the common %s error',
    async (status, code, retryable) => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          Response.json(
            { error: { message: 'Groq rejected the request' } },
            { status },
          ),
        );
      const provider = new GroqProvider(
        { apiKey: 'secret-key', model: 'test-model' },
        fetchMock,
      );

      const error = await provider
        .generate({ ...generationRequest, knowledge: [] })
        .catch((cause: unknown) => cause);

      expect(error).toBeInstanceOf(AIProviderError);
      expect(error).toMatchObject({
        cause: { name: 'ProviderHttpError' },
        code,
        message: 'Groq rejected the request',
        provider: 'groq',
        retryable,
        status,
      });
    },
  );

  it('preserves safe provider error metadata separately from its message', async () => {
    const provider = new GroqProvider(
      { apiKey: 'secret-key', model: 'test-model' },
      vi.fn<typeof fetch>().mockResolvedValue(
        Response.json(
          {
            error: {
              code: 'service_unavailable',
              message: 'Rejected conversation content',
              type: 'server_error',
            },
          },
          { status: 503 },
        ),
      ),
    );

    const error = await provider
      .generate(generationRequest)
      .catch((cause: unknown) => cause);

    expect(error).toMatchObject({
      cause: {
        code: 'service_unavailable',
        name: 'ProviderHttpError',
        type: 'server_error',
      },
      message: 'Rejected conversation content',
    });
  });

  it('maps connection failures to a retryable network error', async () => {
    const provider = new GroqProvider(
      { apiKey: 'secret-key', model: 'test-model' },
      vi.fn<typeof fetch>().mockRejectedValue(new Error('connection reset')),
    );

    const error = await provider
      .generate(generationRequest)
      .catch((cause: unknown) => cause);

    expect(error).toMatchObject({
      code: 'network',
      provider: 'groq',
      retryable: true,
    });
  });

  it('maps aborted requests to a retryable timeout error', async () => {
    const timeout = new Error('timed out');
    timeout.name = 'TimeoutError';
    const provider = new GroqProvider(
      { apiKey: 'secret-key', model: 'test-model' },
      vi.fn<typeof fetch>().mockRejectedValue(timeout),
    );

    const error = await provider
      .generate(generationRequest)
      .catch((cause: unknown) => cause);

    expect(error).toMatchObject({
      code: 'timeout',
      provider: 'groq',
      retryable: true,
    });
  });

  it('maps a timeout while reading the response body', async () => {
    const timeout = new Error('body timed out');
    timeout.name = 'TimeoutError';
    const response = {
      json: vi.fn().mockRejectedValue(timeout),
      ok: true,
    } as unknown as Response;
    const provider = new GroqProvider(
      { apiKey: 'secret-key', model: 'test-model' },
      vi.fn<typeof fetch>().mockResolvedValue(response),
    );

    const error = await provider
      .generate(generationRequest)
      .catch((cause: unknown) => cause);

    expect(error).toMatchObject({
      code: 'timeout',
      provider: 'groq',
      retryable: true,
    });
  });

  it('rejects successful responses that do not match the Groq contract', async () => {
    const provider = new GroqProvider(
      { apiKey: 'secret-key', model: 'test-model' },
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          Response.json({ choices: [], model: 'test-model', usage: {} }),
        ),
    );

    const error = await provider
      .generate(generationRequest)
      .catch((cause: unknown) => cause);

    expect(error).toMatchObject({
      code: 'unexpected_response',
      provider: 'groq',
      retryable: false,
    });
  });

  it('validates externally supplied generation parameters', () => {
    expect(
      () =>
        new GroqProvider({
          apiKey: 'secret-key',
          model: 'test-model',
          temperature: 3,
        }),
    ).toThrow('temperature must be between 0 and 2');
    expect(
      () =>
        new GroqProvider({
          apiKey: 'secret-key',
          maxCompletionTokens: 0,
          model: 'test-model',
        }),
    ).toThrow('maxCompletionTokens must be a positive integer');
  });
});
