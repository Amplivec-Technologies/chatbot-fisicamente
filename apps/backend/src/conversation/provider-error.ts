export type AIProviderErrorCode =
  | 'authentication'
  | 'invalid_request'
  | 'network'
  | 'quota_exceeded'
  | 'rate_limit'
  | 'timeout'
  | 'unexpected_response'
  | 'unavailable';

export interface AIProviderErrorOptions {
  cause?: unknown;
  provider: string;
  retryable: boolean;
  status?: number;
}

export class AIProviderError extends Error {
  readonly code: AIProviderErrorCode;
  readonly provider: string;
  readonly retryable: boolean;
  readonly status?: number;

  constructor(
    code: AIProviderErrorCode,
    message: string,
    options: AIProviderErrorOptions,
  ) {
    super(message, { cause: options.cause });
    this.name = 'AIProviderError';
    this.code = code;
    this.provider = options.provider;
    this.retryable = options.retryable;
    this.status = options.status;
  }
}
