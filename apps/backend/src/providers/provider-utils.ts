import { AIProviderError, type KnowledgeResource } from '../conversation';

export const PROVIDER_TIMEOUT_MILLISECONDS = 90_000;

export function formatInstructionContent(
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

export function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'TimeoutError' || error.name === 'AbortError')
  );
}

export function createUnexpectedResponseError(
  providerName: string,
  cause?: unknown,
): AIProviderError {
  return new AIProviderError(
    'unexpected_response',
    'The AI provider returned an invalid response',
    { cause, provider: providerName, retryable: false },
  );
}

export function requireText(value: string, field: string): string {
  if (!isNonEmptyString(value)) {
    throw new TypeError(`${field} must not be empty`);
  }

  return value;
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}
