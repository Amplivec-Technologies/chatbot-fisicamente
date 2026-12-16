import type { AIProvider } from '../conversation';
import { GroqProvider } from './groq-provider';
import { OpenAIProvider } from './openai-provider';

export type AIProviderName = 'groq' | 'openai';

const MAX_COMPLETION_TOKENS: Readonly<Record<AIProviderName, number>> = {
  groq: 2_048,
  openai: 1_024,
};

export interface ProviderEnvironment {
  AI_PROVIDER?: string;
  GROQ_API_KEY?: string;
  GROQ_MAX_COMPLETION_TOKENS?: string;
  GROQ_MODEL?: string;
  GROQ_TEMPERATURE?: string;
  OPENAI_API_KEY?: string;
  OPENAI_MAX_COMPLETION_TOKENS?: string;
  OPENAI_MODEL?: string;
  OPENAI_TEMPERATURE?: string;
}

export function createAIProvider(
  env: ProviderEnvironment,
  fetcher: typeof fetch = fetch,
): AIProvider {
  const providerName = getProviderName(env.AI_PROVIDER);

  if (providerName === 'groq') {
    return new GroqProvider(
      {
        apiKey: requireValue(env.GROQ_API_KEY, 'GROQ_API_KEY'),
        maxCompletionTokens: parseCompletionLimit(
          env.GROQ_MAX_COMPLETION_TOKENS,
          'GROQ_MAX_COMPLETION_TOKENS',
          MAX_COMPLETION_TOKENS.groq,
        ),
        model: requireValue(env.GROQ_MODEL, 'GROQ_MODEL'),
        temperature: parseOptionalNumber(
          env.GROQ_TEMPERATURE,
          'GROQ_TEMPERATURE',
        ),
      },
      fetcher,
    );
  }

  return new OpenAIProvider(
    {
      apiKey: requireValue(env.OPENAI_API_KEY, 'OPENAI_API_KEY'),
      maxCompletionTokens: parseCompletionLimit(
        env.OPENAI_MAX_COMPLETION_TOKENS,
        'OPENAI_MAX_COMPLETION_TOKENS',
        MAX_COMPLETION_TOKENS.openai,
      ),
      model: requireValue(env.OPENAI_MODEL, 'OPENAI_MODEL'),
      temperature: parseOptionalNumber(
        env.OPENAI_TEMPERATURE,
        'OPENAI_TEMPERATURE',
      ),
    },
    fetcher,
  );
}

function getProviderName(value: string | undefined): AIProviderName {
  if (value === 'groq' || value === 'openai') {
    return value;
  }

  throw new TypeError('AI_PROVIDER must be groq or openai');
}

function requireValue(value: string | undefined, name: string): string {
  if (value === undefined || value.trim().length === 0) {
    throw new TypeError(`${name} is required for the selected provider`);
  }

  return value;
}

function parseCompletionLimit(
  value: string | undefined,
  name: string,
  maximum: number,
): number {
  const parsed = Number(requireValue(value, name));

  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > maximum) {
    throw new TypeError(`${name} must be an integer between 1 and ${maximum}`);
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

  const parsed = Number(requireValue(value, name));

  if (!Number.isFinite(parsed)) {
    throw new TypeError(`${name} must be a number`);
  }

  return parsed;
}
