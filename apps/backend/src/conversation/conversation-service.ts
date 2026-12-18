import {
  MAX_CONTEXT_INPUT_MESSAGES,
  MAX_CONTEXT_MESSAGE_LENGTH,
  MAX_PROVIDER_CONTEXT_CHARACTERS,
  MAX_PROVIDER_CONTEXT_MESSAGES,
  MAX_REQUEST_MESSAGE_LENGTH,
  type Conversation,
  type ConversationMessage,
  type ConversationRequest,
  type ConversationResponse,
  type KnowledgeResource,
  type ProviderMetadata,
  type SystemInstructions,
} from './contracts';
import type {
  AIGenerationResponse,
  AIProvider,
  ConversationRequestFailure,
  ConversationRepository,
  KnowledgeRequest,
  KnowledgeSource,
} from './ports';
import { AIProviderError } from './provider-error';

type ConversationServiceDependencies = {
  instructions: SystemInstructions;
  knowledgeSources?: readonly KnowledgeSource[];
  repository?: ConversationRepository;
} & (
  | { provider: AIProvider; routing?: never }
  | {
      provider?: never;
      repository: ConversationRepository;
      routing: ProviderRouting;
    }
);

interface ProviderRouting {
  select(requested: ProviderMetadata | undefined): ProviderMetadata;
  create(selection: ProviderMetadata): AIProvider;
}

export class ConversationService {
  readonly #instructions: SystemInstructions;
  readonly #knowledgeSources: readonly KnowledgeSource[];
  readonly #provider?: AIProvider;
  readonly #repository?: ConversationRepository;
  readonly #routing?: ProviderRouting;

  constructor(dependencies: ConversationServiceDependencies) {
    assertText(dependencies.instructions.content, 'instructions.content');
    assertText(dependencies.instructions.version, 'instructions.version');

    this.#instructions = { ...dependencies.instructions };
    this.#knowledgeSources = dependencies.knowledgeSources ?? [];
    this.#provider = dependencies.provider;
    this.#repository = dependencies.repository;
    this.#routing = dependencies.routing;
  }

  async process(request: ConversationRequest): Promise<ConversationResponse> {
    validateRequest(request);

    const recorded =
      this.#repository === undefined
        ? undefined
        : await this.#executePersistence('find_request', () =>
            this.#repository!.findRequest(request),
          );

    const storedProvider = await this.#getProvider(request);

    if (recorded?.status === 'completed') {
      return recorded.response;
    }

    if (
      recorded !== undefined &&
      recorded !== null &&
      (recorded.status === 'processing' || !recorded.retryable)
    ) {
      throw new ConversationRequestConflictError(recorded.status);
    }

    const selection = storedProvider ?? this.#routing?.select(request.provider);

    let requestStarted = false;

    if (this.#repository !== undefined) {
      requestStarted = await this.#executePersistence('start_request', () =>
        this.#repository!.startRequest({
          conversationId: request.conversationId,
          instructionVersion: this.#instructions.version,
          message: request.message,
          messages: request.context?.messages ?? [],
          ...(selection === undefined ? {} : { provider: selection }),
          requestId: request.requestId,
          sessionId: request.sessionId,
        }),
      );

      if (!requestStarted) {
        const concurrent = await this.#executePersistence('find_request', () =>
          this.#repository!.findRequest(request),
        );

        await this.#getProvider(request);

        if (concurrent?.status === 'completed') {
          return concurrent.response;
        }

        throw new ConversationRequestConflictError(
          concurrent?.status ?? 'processing',
        );
      }
    }

    try {
      const provider = this.#routing?.create(selection!) ?? this.#provider!;
      const messages = await this.#getMessages(request);
      const userMessage: ConversationMessage = {
        content: request.message,
        role: 'user',
      };
      const conversationMessages = [...messages, userMessage];
      const generationMessages = limitMessages(conversationMessages);
      const knowledge = await this.#getKnowledge(request, generationMessages);

      const generation = await provider.generate({
        conversationId: request.conversationId,
        instructions: this.#instructions,
        knowledge,
        messages: generationMessages,
        requestId: request.requestId,
        sessionId: request.sessionId,
      });

      assertText(generation.content, 'provider response content');
      validateGenerationMetadata(generation);

      const assistantMessage: ConversationMessage = {
        content: generation.content,
        role: 'assistant',
      };
      const metadata = {
        instructionVersion: this.#instructions.version,
        provider: selection ?? generation.provider,
        tokenUsage: generation.tokenUsage,
      };
      const conversation: Conversation = {
        conversationId: request.conversationId,
        lastRequestId: request.requestId,
        messages: [...conversationMessages, assistantMessage],
        metadata,
        sessionId: request.sessionId,
      };

      if (this.#repository !== undefined) {
        await this.#executePersistence('complete_request', () =>
          this.#repository!.completeRequest(conversation, knowledge),
        );
      }

      return {
        conversationId: request.conversationId,
        message: assistantMessage,
        metadata,
        requestId: request.requestId,
        sessionId: request.sessionId,
      };
    } catch (error) {
      if (requestStarted) {
        try {
          await this.#repository?.failRequest(
            createRequestFailure(request.requestId, error),
          );
        } catch {
          // Preserve the processing error when failure recording is unavailable.
        }
      }

      throw error;
    }
  }

  async #getProvider(
    request: ConversationRequest,
  ): Promise<ProviderMetadata | null> {
    if (this.#routing === undefined) {
      return null;
    }

    const stored = await this.#executePersistence('find_provider', () =>
      this.#repository!.findProvider(request.conversationId, request.sessionId),
    );

    if (
      stored !== null &&
      request.provider !== undefined &&
      (stored.name !== request.provider.name ||
        stored.model !== request.provider.model)
    ) {
      throw new ConversationProviderConflictError();
    }

    return stored;
  }

  async #getMessages(
    request: ConversationRequest,
  ): Promise<readonly ConversationMessage[]> {
    const conversation =
      this.#repository === undefined
        ? undefined
        : await this.#executePersistence('find_conversation', () =>
            this.#repository!.findById(request.conversationId),
          );

    if (
      conversation !== undefined &&
      conversation !== null &&
      conversation.sessionId !== request.sessionId
    ) {
      throw new Error('The stored conversation belongs to another session');
    }

    if (request.context !== undefined) {
      if (
        request.context.conversationId !== request.conversationId ||
        request.context.sessionId !== request.sessionId
      ) {
        throw new TypeError(
          'context identifiers must match the conversation request',
        );
      }

      validateMessages(request.context.messages, MAX_CONTEXT_INPUT_MESSAGES);

      if (conversation === undefined || conversation === null) {
        return request.context.messages;
      }
    }

    if (conversation === undefined || conversation === null) {
      return [];
    }

    validateMessages(conversation.messages);

    return conversation.messages;
  }

  async #getKnowledge(
    request: ConversationRequest,
    messages: readonly ConversationMessage[],
  ): Promise<readonly KnowledgeResource[]> {
    const knowledgeRequest: KnowledgeRequest = {
      conversationId: request.conversationId,
      message: request.message,
      messages,
      requestId: request.requestId,
      sessionId: request.sessionId,
    };

    const resourceGroups = await Promise.all(
      this.#knowledgeSources.map((source) => source.retrieve(knowledgeRequest)),
    );

    return resourceGroups.flat();
  }

  async #executePersistence<T>(
    operation: string,
    execute: () => Promise<T>,
  ): Promise<T> {
    try {
      return await execute();
    } catch (error) {
      if (error instanceof ConversationPersistenceError) {
        throw error;
      }

      throw new ConversationPersistenceError(operation, { cause: error });
    }
  }
}

export class ConversationPersistenceError extends Error {
  readonly operation: string;

  constructor(operation: string, options?: ErrorOptions) {
    super('Conversation persistence is unavailable', options);
    this.name = 'ConversationPersistenceError';
    this.operation = operation;
  }
}

export class ConversationRequestConflictError extends Error {
  readonly status: 'failed' | 'processing';

  constructor(status: 'failed' | 'processing') {
    super(`The conversation request is already ${status}`);
    this.name = 'ConversationRequestConflictError';
    this.status = status;
  }
}

export class ConversationProviderConflictError extends Error {
  constructor() {
    super('The conversation provider and model cannot be changed');
    this.name = 'ConversationProviderConflictError';
  }
}

function createRequestFailure(
  requestId: string,
  error: unknown,
): ConversationRequestFailure {
  if (error instanceof AIProviderError) {
    return {
      code: error.code,
      requestId,
      retryable: error.retryable,
      source: error.provider,
    };
  }

  if (error instanceof ConversationPersistenceError) {
    return {
      code: 'persistence_unavailable',
      requestId,
      retryable: true,
      source: 'persistence',
    };
  }

  return {
    code: 'processing_failed',
    requestId,
    retryable: false,
    source: 'conversation',
  };
}

function validateRequest(request: ConversationRequest): void {
  assertText(request.conversationId, 'conversationId');
  assertText(request.message, 'message');
  assertText(request.requestId, 'requestId');
  assertText(request.sessionId, 'sessionId');

  if (request.message.length > MAX_REQUEST_MESSAGE_LENGTH) {
    throw new TypeError(
      `message must not exceed ${MAX_REQUEST_MESSAGE_LENGTH} characters`,
    );
  }
}

function validateMessages(
  messages: readonly ConversationMessage[],
  maximumMessages?: number,
): void {
  if (maximumMessages !== undefined && messages.length > maximumMessages) {
    throw new TypeError(
      `context must not contain more than ${maximumMessages} messages`,
    );
  }

  for (const message of messages) {
    assertText(message.content, 'message content');

    if (message.content.length > MAX_CONTEXT_MESSAGE_LENGTH) {
      throw new TypeError(
        `message content must not exceed ${MAX_CONTEXT_MESSAGE_LENGTH} characters`,
      );
    }

    if (message.role !== 'assistant' && message.role !== 'user') {
      throw new TypeError('message role must be assistant or user');
    }
  }
}

function limitMessages(
  messages: readonly ConversationMessage[],
): readonly ConversationMessage[] {
  const selected: ConversationMessage[] = [];
  let characterCount = 0;

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];

    if (
      selected.length === MAX_PROVIDER_CONTEXT_MESSAGES ||
      characterCount + message.content.length > MAX_PROVIDER_CONTEXT_CHARACTERS
    ) {
      break;
    }

    selected.push(message);
    characterCount += message.content.length;
  }

  selected.reverse();

  while (selected[0]?.role === 'assistant') {
    selected.shift();
  }

  return selected;
}

function validateGenerationMetadata(generation: AIGenerationResponse): void {
  assertText(generation.provider.model, 'provider model');
  assertText(generation.provider.name, 'provider name');

  const { input, output, total } = generation.tokenUsage;

  if (
    !Number.isInteger(input) ||
    !Number.isInteger(output) ||
    !Number.isInteger(total) ||
    input < 0 ||
    output < 0 ||
    total < 0 ||
    total !== input + output
  ) {
    throw new TypeError(
      'token usage must contain consistent non-negative integers',
    );
  }
}

function assertText(value: string, field: string): void {
  if (value.trim().length === 0) {
    throw new TypeError(`${field} must not be empty`);
  }
}
