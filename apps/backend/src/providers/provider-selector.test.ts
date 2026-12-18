import { describe, expect, it, vi } from 'vitest';

import type { AIGenerationRequest } from '../conversation';
import {
  createAIProvider,
  type ProviderEnvironment,
} from './provider-selector';

const generationRequest: AIGenerationRequest = {
  conversationId: 'conversation-1',
  instructions: { content: 'Respondé con claridad.', version: 'v1' },
  knowledge: [],
  messages: [{ content: '¿Qué es la fuerza?', role: 'user' }],
  requestId: 'request-1',
  sessionId: 'session-1',
};

describe('createAIProvider', () => {
  it.each([
    {
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      env: {
        AI_PROVIDER: 'groq',
        GROQ_API_KEY: 'groq-key',
        GROQ_MAX_COMPLETION_TOKENS: '512',
        GROQ_MODEL: 'groq-model',
        GROQ_TEMPERATURE: '0.3',
      },
      model: 'groq-model',
      providerName: 'groq',
    },
    {
      endpoint: 'https://api.openai.com/v1/chat/completions',
      env: {
        AI_PROVIDER: 'openai',
        OPENAI_API_KEY: 'openai-key',
        OPENAI_MAX_COMPLETION_TOKENS: '768',
        OPENAI_MODEL: 'openai-model',
        OPENAI_TEMPERATURE: '0.4',
      },
      model: 'openai-model',
      providerName: 'openai',
    },
  ] satisfies Array<{
    endpoint: string;
    env: ProviderEnvironment;
    model: string;
    providerName: string;
  }>)(
    'selects $providerName using only its configuration',
    async ({ endpoint, env, model, providerName }) => {
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
        Response.json({
          choices: [
            {
              message: {
                content: 'Respuesta del proveedor',
                role: 'assistant',
              },
            },
          ],
          model,
          usage: {
            completion_tokens: 4,
            prompt_tokens: 6,
            total_tokens: 10,
          },
        }),
      );
      const provider = createAIProvider(env, fetchMock);

      await expect(provider.generate(generationRequest)).resolves.toMatchObject(
        {
          provider: { model, name: providerName },
        },
      );
      expect(fetchMock.mock.calls[0][0]).toBe(endpoint);
      expect(
        JSON.parse(fetchMock.mock.calls[0][1]!.body as string),
      ).toMatchObject({
        max_completion_tokens: Number(
          env.GROQ_MAX_COMPLETION_TOKENS ?? env.OPENAI_MAX_COMPLETION_TOKENS,
        ),
        model,
        temperature: Number(env.GROQ_TEMPERATURE ?? env.OPENAI_TEMPERATURE),
      });
    },
  );

  it.each([undefined, '', 'unknown'])(
    'rejects unsupported provider value %s',
    (providerName) => {
      expect(() => createAIProvider({ AI_PROVIDER: providerName })).toThrow(
        'AI_PROVIDER must be one of: groq, openai, anthropic',
      );
    },
  );

  it('validates only the required configuration for the selected provider', () => {
    expect(() =>
      createAIProvider({ AI_PROVIDER: 'openai', OPENAI_MODEL: 'gpt-4.1-mini' }),
    ).toThrow('OPENAI_API_KEY is required for the selected provider');

    expect(() =>
      createAIProvider({
        AI_PROVIDER: 'groq',
        GROQ_API_KEY: 'groq-key',
        GROQ_MAX_COMPLETION_TOKENS: '1024',
        GROQ_MODEL: 'groq-model',
      }),
    ).not.toThrow();
  });

  it('rejects malformed and out-of-range generation parameters', () => {
    expect(() =>
      createAIProvider({
        AI_PROVIDER: 'groq',
        GROQ_API_KEY: 'groq-key',
        GROQ_MAX_COMPLETION_TOKENS: '1024',
        GROQ_MODEL: 'groq-model',
        GROQ_TEMPERATURE: 'not-a-number',
      }),
    ).toThrow('GROQ_TEMPERATURE must be a number');

    expect(() =>
      createAIProvider({
        AI_PROVIDER: 'openai',
        OPENAI_API_KEY: 'openai-key',
        OPENAI_MAX_COMPLETION_TOKENS: '0',
        OPENAI_MODEL: 'openai-model',
      }),
    ).toThrow(
      'OPENAI_MAX_COMPLETION_TOKENS must be an integer between 1 and 1024',
    );
  });

  it('rejects generation limits above each provider policy', () => {
    expect(() =>
      createAIProvider({
        AI_PROVIDER: 'groq',
        GROQ_API_KEY: 'groq-key',
        GROQ_MAX_COMPLETION_TOKENS: '2049',
        GROQ_MODEL: 'groq-model',
      }),
    ).toThrow(
      'GROQ_MAX_COMPLETION_TOKENS must be an integer between 1 and 2048',
    );

    expect(() =>
      createAIProvider({
        AI_PROVIDER: 'openai',
        OPENAI_API_KEY: 'openai-key',
        OPENAI_MAX_COMPLETION_TOKENS: '1025',
        OPENAI_MODEL: 'openai-model',
      }),
    ).toThrow(
      'OPENAI_MAX_COMPLETION_TOKENS must be an integer between 1 and 1024',
    );
  });

  it('validates Anthropic generation settings before sending a request', () => {
    const env = {
      AI_PROVIDER: 'anthropic',
      ANTHROPIC_API_KEY: 'anthropic-key',
      ANTHROPIC_MODEL: 'anthropic-model',
      ANTHROPIC_MAX_COMPLETION_TOKENS: '1024',
    };

    expect(() => createAIProvider(env)).not.toThrow();

    expect(() =>
      createAIProvider({ ...env, ANTHROPIC_TEMPERATURE: '1.1' }),
    ).toThrow('temperature must be between 0 and 1');

    expect(() =>
      createAIProvider({ ...env, ANTHROPIC_MAX_COMPLETION_TOKENS: '1025' }),
    ).toThrow(
      'ANTHROPIC_MAX_COMPLETION_TOKENS must be an integer between 1 and 1024',
    );
  });
});
