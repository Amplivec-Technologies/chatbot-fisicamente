import type {
  Conversation,
  ConversationMessage,
  ConversationResponse,
  KnowledgeResource,
  ProviderMetadata,
  SystemInstructions,
  TokenUsage,
} from './contracts';

export interface AIGenerationRequest {
  conversationId: string;
  instructions: SystemInstructions;
  knowledge: readonly KnowledgeResource[];
  messages: readonly ConversationMessage[];
  requestId: string;
  sessionId: string;
}

export interface AIGenerationResponse {
  content: string;
  provider: ProviderMetadata;
  tokenUsage: TokenUsage;
}

export interface AIProvider {
  generate(request: AIGenerationRequest): Promise<AIGenerationResponse>;
}

export interface ConversationRepository {
  completeRequest(
    conversation: Conversation,
    knowledge: readonly KnowledgeResource[],
  ): Promise<void>;
  failRequest(failure: ConversationRequestFailure): Promise<void>;
  findById(conversationId: string): Promise<Conversation | null>;
  findProvider(
    conversationId: string,
    sessionId: string,
  ): Promise<ProviderMetadata | null>;
  findRequest(
    request: Pick<
      ConversationRequestStart,
      'conversationId' | 'message' | 'requestId' | 'sessionId'
    >,
  ): Promise<RecordedConversationRequest | null>;
  startRequest(request: ConversationRequestStart): Promise<boolean>;
}

export interface ConversationRequestStart {
  conversationId: string;
  instructionVersion: string;
  message: string;
  messages: readonly ConversationMessage[];
  provider?: ProviderMetadata;
  requestId: string;
  sessionId: string;
}

export interface ConversationRequestFailure {
  code: string;
  requestId: string;
  retryable: boolean;
  source: string;
}

export type RecordedConversationRequest =
  | { status: 'completed'; response: ConversationResponse }
  | { status: 'failed'; retryable: boolean }
  | { status: 'processing' };

export interface KnowledgeRequest {
  conversationId: string;
  message: string;
  messages: readonly ConversationMessage[];
  requestId: string;
  sessionId: string;
}

export interface KnowledgeSource {
  retrieve(request: KnowledgeRequest): Promise<readonly KnowledgeResource[]>;
}
