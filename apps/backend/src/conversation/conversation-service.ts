import type {
  Conversation,
  ConversationMessage,
  ConversationRequest,
  ConversationResponse,
  KnowledgeResource,
  SystemInstructions,
} from './contracts';
import type {
  AIGenerationResponse,
  AIProvider,
  ConversationRepository,
  KnowledgeRequest,
  KnowledgeSource,
} from './ports';

export interface ConversationServiceDependencies {
  instructions: SystemInstructions;
  knowledgeSources?: readonly KnowledgeSource[];
  provider: AIProvider;
  repository?: ConversationRepository;
}

export class ConversationService {
  readonly #instructions: SystemInstructions;
  readonly #knowledgeSources: readonly KnowledgeSource[];
  readonly #provider: AIProvider;
  readonly #repository?: ConversationRepository;

  constructor(dependencies: ConversationServiceDependencies) {
    assertText(dependencies.instructions.content, 'instructions.content');
    assertText(dependencies.instructions.version, 'instructions.version');

    this.#instructions = { ...dependencies.instructions };
    this.#knowledgeSources = dependencies.knowledgeSources ?? [];
    this.#provider = dependencies.provider;
    this.#repository = dependencies.repository;
  }

  async process(request: ConversationRequest): Promise<ConversationResponse> {
    validateRequest(request);

    const messages = await this.#getMessages(request);
    const userMessage: ConversationMessage = {
      content: request.message,
      role: 'user',
    };
    const generationMessages = [...messages, userMessage];
    const knowledge = await this.#getKnowledge(request, generationMessages);

    const generation = await this.#provider.generate({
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
      provider: generation.provider,
      tokenUsage: generation.tokenUsage,
    };
    const conversation: Conversation = {
      conversationId: request.conversationId,
      lastRequestId: request.requestId,
      messages: [...generationMessages, assistantMessage],
      metadata,
      sessionId: request.sessionId,
    };

    await this.#repository?.save(conversation);

    return {
      conversationId: request.conversationId,
      message: assistantMessage,
      metadata,
      requestId: request.requestId,
      sessionId: request.sessionId,
    };
  }

  async #getMessages(
    request: ConversationRequest,
  ): Promise<readonly ConversationMessage[]> {
    if (request.context !== undefined) {
      validateMessages(request.context.messages);

      return request.context.messages;
    }

    if (this.#repository === undefined) {
      return [];
    }

    const conversation = await this.#repository.findById(
      request.conversationId,
    );

    if (conversation === null) {
      return [];
    }

    if (conversation.sessionId !== request.sessionId) {
      throw new Error('The stored conversation belongs to another session');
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
}

function validateRequest(request: ConversationRequest): void {
  assertText(request.conversationId, 'conversationId');
  assertText(request.message, 'message');
  assertText(request.requestId, 'requestId');
  assertText(request.sessionId, 'sessionId');
}

function validateMessages(messages: readonly ConversationMessage[]): void {
  for (const message of messages) {
    assertText(message.content, 'message content');

    if (message.role !== 'assistant' && message.role !== 'user') {
      throw new TypeError('message role must be assistant or user');
    }
  }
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
