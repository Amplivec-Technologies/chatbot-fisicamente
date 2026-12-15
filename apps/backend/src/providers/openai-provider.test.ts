import { describe, expect, it, vi } from 'vitest';

import { AIProviderError, type AIGenerationRequest } from '../conversation';
import { OpenAIProvider } from './openai-provider';

const generationRequest: AIGenerationRequest = {
  conversationId: 'conversation-1',
  instructions: {
    content: 'Respondé como docente de física.',
    version: 'v1',
  },
  knowledge: [
    {
      content: 'La energía cinética depende de la masa y la velocidad.',
      id: 'kinetic-energy-note',
    },
  ],
  messages: [
    { content: 'Quiero estudiar energía.', role: 'assistant' },
    { content: '¿Qué es la energía cinética?', role: 'user' },
  ],
  requestId: 'request-1',
  sessionId: 'session-1',
};

describe('OpenAIProvider', () => {
  it('transforms the generation request and normalizes the OpenAI response', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        choices: [
          {
            message: {
              content: 'Es la energía asociada al movimiento.',
              role: 'assistant',
            },
          },
        ],
        model: 'gpt-4.1-mini-2025-04-14',
        usage: {
          completion_tokens: 8,
          prompt_tokens: 27,
          total_tokens: 35,
        },
      }),
    );
    const provider = new OpenAIProvider(
      {
        apiKey: 'secret-key',
        maxCompletionTokens: 512,
        model: 'gpt-4.1-mini',
        temperature: 0.2,
      },
      fetchMock,
    );

    await expect(provider.generate(generationRequest)).resolves.toEqual({
      content: 'Es la energía asociada al movimiento.',
      provider: { model: 'gpt-4.1-mini-2025-04-14', name: 'openai' },
      tokenUsage: { input: 27, output: 8, total: 35 },
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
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
            'Respondé como docente de física.\n\nContexto de referencia:\n[kinetic-energy-note]\nLa energía cinética depende de la masa y la velocidad.',
          role: 'developer',
        },
        { content: 'Quiero estudiar energía.', role: 'assistant' },
        { content: '¿Qué es la energía cinética?', role: 'user' },
      ],
      model: 'gpt-4.1-mini',
      store: false,
      temperature: 0.2,
    });
  });

  it.each([
    [401, 'authentication', false],
    [429, 'rate_limit', true],
    [408, 'unavailable', true],
    [500, 'unavailable', true],
  ] as const)(
    'maps status %i to the common %s error',
    async (status, code, retryable) => {
      const provider = new OpenAIProvider(
        { apiKey: 'secret-key', model: 'gpt-4.1-mini' },
        vi
          .fn<typeof fetch>()
          .mockResolvedValue(
            Response.json(
              { error: { message: 'OpenAI rejected the request' } },
              { status },
            ),
          ),
      );

      const error = await provider
        .generate({ ...generationRequest, knowledge: [] })
        .catch((cause: unknown) => cause);

      expect(error).toBeInstanceOf(AIProviderError);
      expect(error).toMatchObject({
        code,
        message: 'OpenAI rejected the request',
        provider: 'openai',
        retryable,
        status,
      });
    },
  );

  it('maps exhausted OpenAI quota to a non-retryable error', async () => {
    const provider = new OpenAIProvider(
      { apiKey: 'secret-key', model: 'gpt-4.1-mini' },
      vi.fn<typeof fetch>().mockResolvedValue(
        Response.json(
          {
            error: {
              code: 'credit_balance_exhausted',
              message: 'Your credit balance is exhausted',
            },
          },
          { status: 429 },
        ),
      ),
    );

    const error = await provider
      .generate(generationRequest)
      .catch((cause: unknown) => cause);

    expect(error).toMatchObject({
      code: 'quota_exceeded',
      provider: 'openai',
      retryable: false,
      status: 429,
    });
  });

  it('maps connection failures to the OpenAI network error', async () => {
    const provider = new OpenAIProvider(
      { apiKey: 'secret-key', model: 'gpt-4.1-mini' },
      vi.fn<typeof fetch>().mockRejectedValue(new Error('connection reset')),
    );

    const error = await provider
      .generate(generationRequest)
      .catch((cause: unknown) => cause);

    expect(error).toMatchObject({
      code: 'network',
      provider: 'openai',
      retryable: true,
    });
  });

  it('rejects successful responses that do not match the OpenAI contract', async () => {
    const provider = new OpenAIProvider(
      { apiKey: 'secret-key', model: 'gpt-4.1-mini' },
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          Response.json({ choices: [], model: 'gpt-4.1-mini', usage: {} }),
        ),
    );

    const error = await provider
      .generate(generationRequest)
      .catch((cause: unknown) => cause);

    expect(error).toMatchObject({
      code: 'unexpected_response',
      provider: 'openai',
      retryable: false,
    });
  });
});
