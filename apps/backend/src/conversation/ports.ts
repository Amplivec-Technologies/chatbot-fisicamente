import type {
  Conversation,
  ConversationMessage,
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
  findById(conversationId: string): Promise<Conversation | null>;
  save(conversation: Conversation): Promise<void>;
}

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
