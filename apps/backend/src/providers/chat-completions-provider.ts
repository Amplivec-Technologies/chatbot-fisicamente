import {
  AIProviderError,
  type AIGenerationRequest,
  type AIGenerationResponse,
  type AIProvider,
  type AIProviderErrorCode,
  type KnowledgeResource,
} from '../conversation';

export interface ChatCompletionsProviderConfig {
  apiKey: string;
  endpoint: string;
  instructionRole: 'developer' | 'system';
  maxCompletionTokens?: number;
  model: string;
  providerName: string;
  store?: boolean;
  temperature?: number;
}

interface ChatCompletionMessage {
  content: string;
  role: 'assistant' | 'developer' | 'system' | 'user';
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: { content?: unknown; role?: unknown };
  }>;
  model?: unknown;
  usage?: {
    completion_tokens?: unknown;
    prompt_tokens?: unknown;
    total_tokens?: unknown;
  };
}

interface ProviderHttpErrorDetails {
  code?: string;
  name: 'ProviderHttpError';
  type?: string;
}

const PROVIDER_TIMEOUT_MILLISECONDS = 90_000;

export class ChatCompletionsProvider implements AIProvider {
  readonly #apiKey: string;
  readonly #endpoint: string;
  readonly #fetch: typeof fetch;
  readonly #instructionRole: 'developer' | 'system';
  readonly #maxCompletionTokens?: number;
  readonly #model: string;
  readonly #providerName: string;
  readonly #store?: boolean;
  readonly #temperature?: number;

  constructor(
    config: ChatCompletionsProviderConfig,
    fetcher: typeof fetch = fetch,
  ) {
    this.#apiKey = requireText(config.apiKey, 'apiKey');
    this.#endpoint = requireText(config.endpoint, 'endpoint');
    this.#instructionRole = config.instructionRole;
    this.#maxCompletionTokens = validateMaxCompletionTokens(
      config.maxCompletionTokens,
    );
    this.#model = requireText(config.model, 'model');
    this.#providerName = requireText(config.providerName, 'providerName');
    this.#store = config.store;
    this.#temperature = validateTemperature(config.temperature);
    this.#fetch = fetcher;
  }

  async generate(request: AIGenerationRequest): Promise<AIGenerationResponse> {
    let response: Response;

    try {
      response = await this.#fetch.call(globalThis, this.#endpoint, {
        body: JSON.stringify({
          ...(this.#maxCompletionTokens === undefined
            ? {}
            : { max_completion_tokens: this.#maxCompletionTokens }),
          messages: createMessages(request, this.#instructionRole),
          model: this.#model,
          ...(this.#store === undefined ? {} : { store: this.#store }),
          ...(this.#temperature === undefined
            ? {}
            : { temperature: this.#temperature }),
        }),
        headers: {
          Authorization: `Bearer ${this.#apiKey}`,
          'Content-Type': 'application/json',
        },
        method: 'POST',
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MILLISECONDS),
      });
    } catch (error) {
      const timedOut = isTimeoutError(error);

      throw new AIProviderError(
        timedOut ? 'timeout' : 'network',
        timedOut
          ? 'The AI provider request timed out'
          : 'Could not connect to the AI provider',
        {
          cause: error,
          provider: this.#providerName,
          retryable: true,
        },
      );
    }

    if (!response.ok) {
      throw await createHttpError(response, this.#providerName);
    }

    let body: unknown;

    try {
      body = await response.json();
    } catch (error) {
      if (isTimeoutError(error)) {
        throw new AIProviderError(
          'timeout',
          'The AI provider request timed out',
          {
            cause: error,
            provider: this.#providerName,
            retryable: true,
          },
        );
      }

      throw createUnexpectedResponseError(this.#providerName, error);
    }

    return normalizeResponse(body, this.#providerName);
  }
}

function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'TimeoutError' || error.name === 'AbortError')
  );
}

function createMessages(
  request: AIGenerationRequest,
  instructionRole: 'developer' | 'system',
): ChatCompletionMessage[] {
  const instructionContent = formatInstructionContent(
    request.instructions.content,
    request.knowledge,
  );

  return [
    { content: instructionContent, role: instructionRole },
    ...request.messages.map((message) => ({
      content: message.content,
      role: message.role,
    })),
  ];
}

function formatInstructionContent(
  instructions: string,
  knowledge: readonly KnowledgeResource[],
): string {
  if (knowledge.length === 0) {
    return instructions;
  }

  const resources = knowledge
    .map((resource) => `[${resource.id}]\n${resource.content}`)
    .join('\n\n');

  return `${instructions}\n\nContexto de referencia:\n${resources}`;
}

function normalizeResponse(
  body: unknown,
  providerName: string,
): AIGenerationResponse {
  if (typeof body !== 'object' || body === null) {
    throw createUnexpectedResponseError(providerName);
  }

  const response = body as ChatCompletionResponse;
  const content = response.choices?.[0]?.message?.content;
  const input = response.usage?.prompt_tokens;
  const output = response.usage?.completion_tokens;
  const total = response.usage?.total_tokens;

  if (
    !isNonEmptyString(content) ||
    !isNonEmptyString(response.model) ||
    !isNonNegativeInteger(input) ||
    !isNonNegativeInteger(output) ||
    !isNonNegativeInteger(total) ||
    total !== input + output
  ) {
    throw createUnexpectedResponseError(providerName);
  }

  return {
    content,
    provider: { model: response.model, name: providerName },
    tokenUsage: { input, output, total },
  };
}

async function createHttpError(
  response: Response,
  providerName: string,
): Promise<AIProviderError> {
  let body: unknown;

  try {
    body = await response.json();
  } catch {
    body = undefined;
  }

  const code = getErrorCode(response.status, body);

  return new AIProviderError(code, getProviderErrorMessage(body), {
    cause: getProviderErrorDetails(body),
    provider: providerName,
    retryable: code === 'rate_limit' || code === 'unavailable',
    status: response.status,
  });
}

function getProviderErrorMessage(body: unknown): string {
  if (typeof body !== 'object' || body === null) {
    return 'The AI provider rejected the request';
  }

  const error = (body as { error?: unknown }).error;

  if (typeof error !== 'object' || error === null) {
    return 'The AI provider rejected the request';
  }

  const message = (error as { message?: unknown }).message;

  return isNonEmptyString(message)
    ? message
    : 'The AI provider rejected the request';
}

function getProviderErrorDetails(body: unknown): ProviderHttpErrorDetails {
  if (typeof body !== 'object' || body === null) {
    return { name: 'ProviderHttpError' };
  }

  const error = (body as { error?: unknown }).error;

  if (typeof error !== 'object' || error === null) {
    return { name: 'ProviderHttpError' };
  }

  const candidate = error as { code?: unknown; type?: unknown };
  const code = isNonEmptyString(candidate.code) ? candidate.code : undefined;
  const type = isNonEmptyString(candidate.type) ? candidate.type : undefined;

  return { code, name: 'ProviderHttpError', type };
}

function getErrorCode(status: number, body: unknown): AIProviderErrorCode {
  if (status === 401 || status === 403) {
    return 'authentication';
  }

  if (status === 429) {
    return isQuotaError(body) ? 'quota_exceeded' : 'rate_limit';
  }

  if (status === 408 || status === 409 || status >= 500) {
    return 'unavailable';
  }

  return 'invalid_request';
}

function isQuotaError(body: unknown): boolean {
  if (typeof body !== 'object' || body === null) {
    return false;
  }

  const error = (body as { error?: unknown }).error;

  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const code = (error as { code?: unknown }).code;

  return (
    typeof code === 'string' &&
    [
      'api_key_spend_limit_exceeded',
      'billing_hard_limit_reached',
      'credit_balance_exhausted',
      'insufficient_quota',
      'organization_spend_limit_exceeded',
      'organization_usage_limit_exceeded',
      'project_spend_limit_exceeded',
    ].includes(code)
  );
}

function createUnexpectedResponseError(
  providerName: string,
  cause?: unknown,
): AIProviderError {
  return new AIProviderError(
    'unexpected_response',
    'The AI provider returned an invalid response',
    {
      cause,
      provider: providerName,
      retryable: false,
    },
  );
}

function validateTemperature(value: number | undefined): number | undefined {
  if (
    value !== undefined &&
    (!Number.isFinite(value) || value < 0 || value > 2)
  ) {
    throw new TypeError('temperature must be between 0 and 2');
  }

  return value;
}

function validateMaxCompletionTokens(
  value: number | undefined,
): number | undefined {
  if (value !== undefined && (!Number.isInteger(value) || value <= 0)) {
    throw new TypeError('maxCompletionTokens must be a positive integer');
  }

  return value;
}

function requireText(value: string, field: string): string {
  if (!isNonEmptyString(value)) {
    throw new TypeError(`${field} must not be empty`);
  }

  return value;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0;
}
