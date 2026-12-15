export type ConversationMessageRole = 'assistant' | 'user';

export interface ConversationMessage {
  content: string;
  role: ConversationMessageRole;
}

export interface ConversationContext {
  messages: readonly ConversationMessage[];
}

export interface ConversationRequest {
  context?: ConversationContext;
  conversationId: string;
  message: string;
  requestId: string;
  sessionId: string;
}

export interface TokenUsage {
  input: number;
  output: number;
  total: number;
}

export interface ProviderMetadata {
  model: string;
  name: string;
}

export interface ConversationMetadata {
  instructionVersion: string;
  provider: ProviderMetadata;
  tokenUsage: TokenUsage;
}

export interface ConversationResponse {
  conversationId: string;
  message: ConversationMessage;
  metadata: ConversationMetadata;
  requestId: string;
  sessionId: string;
}

export interface Conversation {
  conversationId: string;
  lastRequestId: string;
  messages: readonly ConversationMessage[];
  metadata: ConversationMetadata;
  sessionId: string;
}

export interface SystemInstructions {
  content: string;
  version: string;
}

export interface KnowledgeResource {
  content: string;
  id: string;
  metadata?: Readonly<Record<string, string>>;
}
