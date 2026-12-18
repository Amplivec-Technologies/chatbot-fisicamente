import {
  AIProviderError,
  type AIGenerationRequest,
  type AIGenerationResponse,
  type AIProvider,
  type AIProviderErrorCode,
} from '../conversation';
import {
  createUnexpectedResponseError,
  formatInstructionContent,
  isNonEmptyString,
  isNonNegativeInteger,
  isTimeoutError,
  PROVIDER_TIMEOUT_MILLISECONDS,
  requireText,
} from './provider-utils';

const ANTHROPIC_MESSAGES_URL = 'https://api.anthropic.com/v1/messages';
const PROVIDER_NAME = 'anthropic';

export interface AnthropicProviderConfig {
  apiKey: string;
  maxCompletionTokens: number;
  model: string;
  temperature?: number;
}

interface AnthropicMessage {
  content?: unknown;
  model?: unknown;
  usage?: {
    cache_creation_input_tokens?: unknown;
    cache_read_input_tokens?: unknown;
    input_tokens?: unknown;
    output_tokens?: unknown;
  };
}

interface AnthropicError {
  error?: {
    details?: { error_code?: unknown };
    message?: unknown;
    type?: unknown;
  };
}

export class AnthropicProvider implements AIProvider {
  readonly #config: AnthropicProviderConfig;
  readonly #fetch: typeof fetch;

  constructor(config: AnthropicProviderConfig, fetcher: typeof fetch = fetch) {
    const { apiKey, maxCompletionTokens, model, temperature } = config;
    requireText(apiKey, 'apiKey');
    requireText(model, 'model');

    if (!Number.isInteger(maxCompletionTokens) || maxCompletionTokens <= 0) {
      throw new TypeError('maxCompletionTokens must be a positive integer');
    }

    if (
      temperature !== undefined &&
      (!Number.isFinite(temperature) || temperature < 0 || temperature > 1)
    ) {
      throw new TypeError('temperature must be between 0 and 1');
    }

    this.#config = { apiKey, maxCompletionTokens, model, temperature };
    this.#fetch = fetcher;
  }

  async generate(request: AIGenerationRequest): Promise<AIGenerationResponse> {
    const { apiKey, maxCompletionTokens, model, temperature } = this.#config;
    let response: Response;

    try {
      response = await this.#fetch.call(globalThis, ANTHROPIC_MESSAGES_URL, {
        body: JSON.stringify({
          max_tokens: maxCompletionTokens,
          messages: request.messages.map(({ content, role }) => ({
            content,
            role,
          })),
          model,
          system: formatInstructionContent(
            request.instructions.content,
            request.knowledge,
          ),
          temperature,
        }),
        headers: {
          // Esta versión admite valores de temperatura distintos del predeterminado.
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
        },
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MILLISECONDS),
      });
    } catch (error) {
      if (isTimeoutError(error)) {
        throw createTimeoutError();
      }

      throw new AIProviderError(
        'network',
        'Could not connect to the AI provider',
        {
          provider: PROVIDER_NAME,
          retryable: true,
        },
      );
    }

    let body: unknown;

    try {
      body = await response.json();
    } catch (error) {
      if (isTimeoutError(error)) {
        throw createTimeoutError();
      }

      if (response.ok) {
        throw createUnexpectedResponseError(PROVIDER_NAME);
      }
    }

    if (!response.ok) {
      const code = getHttpErrorCode(response.status, body);

      throw new AIProviderError(code, 'The AI provider rejected the request', {
        provider: PROVIDER_NAME,
        retryable:
          code === 'rate_limit' || code === 'unavailable' || code === 'timeout',
        status: response.status,
      });
    }

    return normalizeResponse(body);
  }
}

function normalizeResponse(body: unknown): AIGenerationResponse {
  if (typeof body !== 'object' || body === null) {
    throw createUnexpectedResponseError(PROVIDER_NAME);
  }

  const { content, model, usage } = body as AnthropicMessage;
  const input = usage?.input_tokens;
  const output = usage?.output_tokens;
  const cacheCreation = usage?.cache_creation_input_tokens ?? 0;
  const cacheRead = usage?.cache_read_input_tokens ?? 0;

  if (
    !Array.isArray(content) ||
    !isNonEmptyString(model) ||
    !isNonNegativeInteger(input) ||
    !isNonNegativeInteger(output) ||
    !isNonNegativeInteger(cacheCreation) ||
    !isNonNegativeInteger(cacheRead)
  ) {
    throw createUnexpectedResponseError(PROVIDER_NAME);
  }

  const textBlocks: string[] = [];

  for (const block of content as Array<{
    type?: unknown;
    text?: unknown;
  } | null>) {
    if (block?.type === 'text') {
      if (typeof block.text !== 'string') {
        throw createUnexpectedResponseError(PROVIDER_NAME);
      }

      textBlocks.push(block.text);
    }
  }

  const text = textBlocks.join('');

  if (!isNonEmptyString(text)) {
    throw createUnexpectedResponseError(PROVIDER_NAME);
  }

  const totalInput = input + cacheCreation + cacheRead;

  return {
    content: text,
    provider: { model, name: PROVIDER_NAME },
    tokenUsage: { input: totalInput, output, total: totalInput + output },
  };
}

function createTimeoutError(): AIProviderError {
  return new AIProviderError('timeout', 'The AI provider request timed out', {
    provider: PROVIDER_NAME,
    retryable: true,
  });
}

function getHttpErrorCode(status: number, body: unknown): AIProviderErrorCode {
  const error = (body as AnthropicError | null | undefined)?.error;

  if (status === 401 || status === 403) {
    return 'authentication';
  }

  if (
    status === 402 ||
    error?.details?.error_code === 'enforced_spend_limit_reached'
  ) {
    return 'quota_exceeded';
  }

  if (status === 400 && typeof error?.message === 'string') {
    if (
      error.message.startsWith(
        'You have reached your specified API usage limits',
      ) ||
      error.message.startsWith(
        'You have reached your specified workspace API usage limits',
      )
    ) {
      return 'quota_exceeded';
    }
  }

  if (status === 429) {
    return 'rate_limit';
  }

  if (status === 408 || status === 504 || error?.type === 'timeout_error') {
    return 'timeout';
  }

  if (status === 409 || status >= 500) {
    return 'unavailable';
  }

  return 'invalid_request';
}
