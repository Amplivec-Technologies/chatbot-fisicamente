import type { AIProvider, ProviderMetadata } from '../conversation';
import { AnthropicProvider } from './anthropic-provider';
import { GroqProvider } from './groq-provider';
import { OpenAIProvider } from './openai-provider';

const PROVIDER_NAMES = ['groq', 'openai', 'anthropic'] as const;

export type AIProviderName = (typeof PROVIDER_NAMES)[number];
export const DEFAULT_PROVIDER = 'groq';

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
  selection?: ProviderMetadata,
): AIProvider {
  const name = requireProviderName(selection?.name ?? env.AI_PROVIDER);
  const prefix = name.toUpperCase() as Uppercase<AIProviderName>;
  const config = {
    apiKey: requireValue(env[`${prefix}_API_KEY`], `${prefix}_API_KEY`),
    model: requireValue(
      selection?.model ?? env[`${prefix}_MODEL`],
      `${prefix}_MODEL`,
    ),
    maxCompletionTokens: parseCompletionLimit(
      env[`${prefix}_MAX_COMPLETION_TOKENS`],
      `${prefix}_MAX_COMPLETION_TOKENS`,
      MAX_COMPLETION_TOKENS[name],
    ),
    temperature: parseOptionalNumber(
      env[`${prefix}_TEMPERATURE`],
      `${prefix}_TEMPERATURE`,
    ),
  };

  switch (name) {
    case 'anthropic':
      return new AnthropicProvider(config, fetcher);
    case 'groq':
      return new GroqProvider(config, fetcher);
    case 'openai':
      return new OpenAIProvider(config, fetcher);
  }
}

export function listProviders(
  env: ProviderEnvironment,
): Array<{ name: string; model: string | null }> {
  return PROVIDER_NAMES.map((name) => {
    const prefix = name.toUpperCase() as Uppercase<AIProviderName>;
    return { model: env[`${prefix}_MODEL`]?.trim() || null, name };
  });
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
