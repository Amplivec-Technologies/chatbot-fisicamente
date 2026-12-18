import { describe, expect, it, vi } from 'vitest';

import type { AIGenerationRequest } from '../conversation';
import { AnthropicProvider } from './anthropic-provider';

const config = {
  apiKey: 'anthropic-test-key',
  maxCompletionTokens: 1_024,
  model: 'claude-test-model',
  temperature: 0.2,
};

const generationRequest: AIGenerationRequest = {
  conversationId: 'conversation-1',
  instructions: { content: 'Respondé como tutor.', version: 'v1' },
  knowledge: [{ content: 'Marco pedagógico.', id: 'kip' }],
  messages: [
    { content: '¿Qué es la fuerza?', role: 'user' },
    { content: '¿Se te ocurre un ejemplo?', role: 'assistant' },
    { content: 'Empujar una caja.', role: 'user' },
  ],
  requestId: 'request-1',
  sessionId: 'session-1',
};

describe('AnthropicProvider', () => {
  it('maps the Messages API request and combines text blocks and usage', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        content: [
          { type: 'text', text: 'Buen ejemplo. ' },
          { type: 'thinking', thinking: 'No se muestra.' },
          { type: 'text', text: '¿Qué cambia al empujar?' },
        ],
        model: 'claude-resolved-model',
        usage: {
          cache_creation_input_tokens: 3,
          cache_read_input_tokens: 7,
          input_tokens: 11,
          output_tokens: 6,
        },
      }),
    );

    const provider = new AnthropicProvider(config, fetchMock);

    await expect(provider.generate(generationRequest)).resolves.toEqual({
      content: 'Buen ejemplo. ¿Qué cambia al empujar?',
      provider: { model: 'claude-resolved-model', name: 'anthropic' },
      tokenUsage: { input: 21, output: 6, total: 27 },
    });

    const [endpoint, options] = fetchMock.mock.calls[0];
    expect(endpoint).toBe('https://api.anthropic.com/v1/messages');
    expect(options).toMatchObject({
      headers: {
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
        'x-api-key': config.apiKey,
      },
      method: 'POST',
      redirect: 'error',
    });
    expect(JSON.parse(options?.body as string)).toEqual({
      max_tokens: 1_024,
      messages: generationRequest.messages,
      model: config.model,
      system:
        'Respondé como tutor.\n\nContexto de referencia:\n[kip]\nMarco pedagógico.',
      temperature: 0.2,
    });
  });

  it.each([
    [401, {}, 'authentication', false],
    [402, {}, 'quota_exceeded', false],
    [
      400,
      { message: 'You have reached your specified workspace API usage limits' },
      'quota_exceeded',
      false,
    ],
    [429, {}, 'rate_limit', true],
    [
      429,
      { details: { error_code: 'enforced_spend_limit_reached' } },
      'quota_exceeded',
      false,
    ],
    [504, {}, 'timeout', true],
    [529, {}, 'unavailable', true],
  ])(
    'normalizes HTTP %i with details %j',
    async (status, error, code, retryable) => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(Response.json({ error }, { status }));
      const provider = new AnthropicProvider(config, fetchMock);

      await expect(provider.generate(generationRequest)).rejects.toMatchObject({
        code,
        message: 'The AI provider rejected the request',
        provider: 'anthropic',
        retryable,
        status,
      });
    },
  );

  it('rejects responses without textual content', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        content: [{ type: 'thinking', thinking: 'Sin respuesta visible.' }],
        model: config.model,
        usage: { input_tokens: 11, output_tokens: 6 },
      }),
    );

    const provider = new AnthropicProvider(config, fetchMock);

    await expect(provider.generate(generationRequest)).rejects.toMatchObject({
      code: 'unexpected_response',
      provider: 'anthropic',
      retryable: false,
    });
  });
});
