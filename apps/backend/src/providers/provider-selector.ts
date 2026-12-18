import type { AIProvider } from '../conversation';
import { AnthropicProvider } from './anthropic-provider';
import { GroqProvider } from './groq-provider';
import { OpenAIProvider } from './openai-provider';

const PROVIDER_NAMES = ['groq', 'openai', 'anthropic'] as const;

export type AIProviderName = (typeof PROVIDER_NAMES)[number];

const MAX_COMPLETION_TOKENS: Readonly<Record<AIProviderName, number>> = {
  anthropic: 1_024,
  groq: 2_048,
  openai: 1_024,
};

export interface ProviderEnvironment {
  AI_PROVIDER?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_MAX_COMPLETION_TOKENS?: string;
  ANTHROPIC_MODEL?: string;
  ANTHROPIC_TEMPERATURE?: string;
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
  const providerName = requireProviderName(env.AI_PROVIDER);

  if (providerName === 'anthropic') {
    return new AnthropicProvider(
      {
        apiKey: requireValue(env.ANTHROPIC_API_KEY, 'ANTHROPIC_API_KEY'),
        maxCompletionTokens: parseCompletionLimit(
          env.ANTHROPIC_MAX_COMPLETION_TOKENS,
          'ANTHROPIC_MAX_COMPLETION_TOKENS',
          MAX_COMPLETION_TOKENS.anthropic,
        ),
        model: requireValue(env.ANTHROPIC_MODEL, 'ANTHROPIC_MODEL'),
        temperature: parseOptionalNumber(
          env.ANTHROPIC_TEMPERATURE,
          'ANTHROPIC_TEMPERATURE',
        ),
      },
      fetcher,
    );
  }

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

export function getProviderName(
  value: string | undefined,
): AIProviderName | undefined {
  return PROVIDER_NAMES.find((name) => name === value);
}

export function requireProviderName(value: string | undefined): AIProviderName {
  const providerName = getProviderName(value);

  if (providerName === undefined) {
    throw new TypeError(
      `AI_PROVIDER must be one of: ${PROVIDER_NAMES.join(', ')}`,
    );
  }

  return providerName;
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
