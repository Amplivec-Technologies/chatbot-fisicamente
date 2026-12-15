import {
  AIProviderError,
  type AIGenerationRequest,
  type AIGenerationResponse,
  type AIProvider,
  type AIProviderErrorCode,
  type KnowledgeResource,
} from '../conversation';

const GROQ_CHAT_COMPLETIONS_URL =
  'https://api.groq.com/openai/v1/chat/completions';
const PROVIDER_NAME = 'groq';

export interface GroqProviderConfig {
  apiKey: string;
  maxCompletionTokens?: number;
  model: string;
  temperature?: number;
}

interface GroqChatMessage {
  content: string;
  role: 'assistant' | 'system' | 'user';
}

interface GroqChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: unknown;
      role?: unknown;
    };
  }>;
  model?: unknown;
  usage?: {
    completion_tokens?: unknown;
    prompt_tokens?: unknown;
    total_tokens?: unknown;
  };
}

export class GroqProvider implements AIProvider {
  readonly #apiKey: string;
  readonly #fetch: typeof fetch;
  readonly #maxCompletionTokens?: number;
  readonly #model: string;
  readonly #temperature?: number;

  constructor(config: GroqProviderConfig, fetcher: typeof fetch = fetch) {
    this.#apiKey = requireText(config.apiKey, 'apiKey');
    this.#model = requireText(config.model, 'model');
    this.#temperature = validateTemperature(config.temperature);
    this.#maxCompletionTokens = validateMaxCompletionTokens(
      config.maxCompletionTokens,
    );
    this.#fetch = fetcher;
  }

  async generate(request: AIGenerationRequest): Promise<AIGenerationResponse> {
    let response: Response;

    try {
      response = await this.#fetch(GROQ_CHAT_COMPLETIONS_URL, {
        body: JSON.stringify({
          ...(this.#maxCompletionTokens === undefined
            ? {}
            : { max_completion_tokens: this.#maxCompletionTokens }),
          messages: createMessages(request),
          model: this.#model,
          ...(this.#temperature === undefined
            ? {}
            : { temperature: this.#temperature }),
        }),
        headers: {
          Authorization: `Bearer ${this.#apiKey}`,
          'Content-Type': 'application/json',
        },
        method: 'POST',
      });
    } catch (error) {
      throw new AIProviderError(
        'network',
        'Could not connect to the AI provider',
        {
          cause: error,
          provider: PROVIDER_NAME,
          retryable: true,
        },
      );
    }

    if (!response.ok) {
      throw await createHttpError(response);
    }

    let body: unknown;

    try {
      body = await response.json();
    } catch (error) {
      throw createUnexpectedResponseError(error);
    }

    return normalizeResponse(body);
  }
}

function createMessages(request: AIGenerationRequest): GroqChatMessage[] {
  const systemContent = formatSystemContent(
    request.instructions.content,
    request.knowledge,
  );

  return [
    { content: systemContent, role: 'system' },
    ...request.messages.map((message) => ({
      content: message.content,
      role: message.role,
    })),
  ];
}

function formatSystemContent(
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

function normalizeResponse(body: unknown): AIGenerationResponse {
  if (typeof body !== 'object' || body === null) {
    throw createUnexpectedResponseError();
  }

  const response = body as GroqChatCompletionResponse;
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
    throw createUnexpectedResponseError();
  }

  return {
    content,
    provider: { model: response.model, name: PROVIDER_NAME },
    tokenUsage: { input, output, total },
  };
}

async function createHttpError(response: Response): Promise<AIProviderError> {
  let body: unknown;

  try {
    body = await response.json();
  } catch {
    body = undefined;
  }

  const providerMessage = getProviderErrorMessage(body);
  const code = getErrorCode(response.status);

  return new AIProviderError(code, providerMessage, {
    provider: PROVIDER_NAME,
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

function getErrorCode(status: number): AIProviderErrorCode {
  if (status === 401 || status === 403) {
    return 'authentication';
  }

  if (status === 429) {
    return 'rate_limit';
  }

  if (status >= 500) {
    return 'unavailable';
  }

  return 'invalid_request';
}

function createUnexpectedResponseError(cause?: unknown): AIProviderError {
  return new AIProviderError(
    'unexpected_response',
    'The AI provider returned an invalid response',
    {
      cause,
      provider: PROVIDER_NAME,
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
