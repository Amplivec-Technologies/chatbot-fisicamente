export type ConversationMessageRole = 'assistant' | 'user';

export const MAX_CONTEXT_INPUT_MESSAGES = 100;
export const MAX_CONTEXT_MESSAGE_LENGTH = 32_000;
export const MAX_PROVIDER_CONTEXT_CHARACTERS = 24_000;
export const MAX_PROVIDER_CONTEXT_MESSAGES = 20;
export const MAX_REQUEST_MESSAGE_LENGTH = 600;

export interface ConversationMessage {
  content: string;
  role: ConversationMessageRole;
}

export interface ConversationContext {
  conversationId: string;
  messages: readonly ConversationMessage[];
  sessionId: string;
}

export interface ConversationRequest {
  context?: ConversationContext;
  conversationId: string;
  message: string;
  provider?: ProviderMetadata;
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
