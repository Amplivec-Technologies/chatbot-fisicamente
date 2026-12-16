export type ConversationMessageRole = 'assistant' | 'user';

export interface ConversationMessage {
  content: string;
  role: ConversationMessageRole;
}

interface ConversationContext {
  conversationId: string;
  messages: readonly ConversationMessage[];
  sessionId: string;
}

interface ConversationRequest {
  context: ConversationContext;
  conversationId: string;
  message: string;
  requestId: string;
  sessionId: string;
}

interface ConversationResponse {
  conversationId: string;
  message: ConversationMessage;
  requestId: string;
  sessionId: string;
}

interface ConversationState {
  conversationId: string;
  messages: ConversationMessage[];
  sessionId: string;
}

export interface ConversationClient {
  getMessages(): readonly ConversationMessage[];
  sendMessage(message: string): Promise<ConversationMessage>;
  startNewConversation(): void;
}

const MAX_CONTEXT_CHARACTERS = 24_000;
const MAX_CONTEXT_MESSAGES = 20;
const MAX_MESSAGE_LENGTH = 32_000;
const MAX_STORED_MESSAGES = 100;
const STORAGE_KEY = 'fisicamente.conversation.v1';

export function createConversationClient(
  apiUrl = import.meta.env.VITE_API_URL,
  storage: Storage = window.sessionStorage,
): ConversationClient {
  if (typeof apiUrl !== 'string' || apiUrl.trim().length === 0) {
    throw new Error('VITE_API_URL no está configurada');
  }

  let state = loadState(storage) ?? createState();
  persistState(storage, state);

  return {
    getMessages(): readonly ConversationMessage[] {
      return state.messages.map((message) => ({ ...message }));
    },

    async sendMessage(message: string): Promise<ConversationMessage> {
      const contextMessages = limitContext(state.messages);
      const userMessage: ConversationMessage = {
        content: message,
        role: 'user',
      };
      const request: ConversationRequest = {
        context: {
          conversationId: state.conversationId,
          messages: contextMessages,
          sessionId: state.sessionId,
        },
        conversationId: state.conversationId,
        message,
        requestId: crypto.randomUUID(),
        sessionId: state.sessionId,
      };

      const response = await fetch(apiUrl, {
        body: JSON.stringify(request),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      });

      if (!response.ok) {
        throw new Error(`La API respondió con estado ${response.status}`);
      }

      const body: unknown = await response.json();

      if (!isConversationResponse(body, request)) {
        throw new Error('La API devolvió una respuesta inválida');
      }

      state.messages = limitStoredMessages([
        ...state.messages,
        userMessage,
        body.message,
      ]);
      persistState(storage, state);

      return body.message;
    },

    startNewConversation(): void {
      state = {
        conversationId: crypto.randomUUID(),
        messages: [],
        sessionId: state.sessionId,
      };
      persistState(storage, state);
    },
  };
}

function createState(): ConversationState {
  return {
    conversationId: crypto.randomUUID(),
    messages: [],
    sessionId: crypto.randomUUID(),
  };
}

function loadState(storage: Storage): ConversationState | null {
  try {
    const storedValue = storage.getItem(STORAGE_KEY);

    if (storedValue === null) {
      return null;
    }

    const value: unknown = JSON.parse(storedValue);

    return isConversationState(value) ? value : null;
  } catch {
    return null;
  }
}

function persistState(storage: Storage, state: ConversationState): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // In-memory state remains available when browser storage is unavailable.
  }
}

function limitContext(
  messages: readonly ConversationMessage[],
): readonly ConversationMessage[] {
  const selected: ConversationMessage[] = [];
  let characterCount = 0;

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];

    if (
      selected.length === MAX_CONTEXT_MESSAGES ||
      characterCount + message.content.length > MAX_CONTEXT_CHARACTERS
    ) {
      break;
    }

    selected.push({ ...message });
    characterCount += message.content.length;
  }

  selected.reverse();

  while (selected[0]?.role === 'assistant') {
    selected.shift();
  }

  return selected;
}

function limitStoredMessages(
  messages: readonly ConversationMessage[],
): ConversationMessage[] {
  return messages
    .slice(-MAX_STORED_MESSAGES)
    .map((message) => ({ ...message }));
}

function isConversationState(value: unknown): value is ConversationState {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const state = value as Partial<ConversationState>;

  return (
    isNonEmptyString(state.conversationId) &&
    isNonEmptyString(state.sessionId) &&
    Array.isArray(state.messages) &&
    state.messages.length <= MAX_STORED_MESSAGES &&
    state.messages.every(isConversationMessage)
  );
}

function isConversationMessage(value: unknown): value is ConversationMessage {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const message = value as Partial<ConversationMessage>;

  return (
    isNonEmptyString(message.content) &&
    message.content.length <= MAX_MESSAGE_LENGTH &&
    (message.role === 'assistant' || message.role === 'user')
  );
}

function isConversationResponse(
  value: unknown,
  request: ConversationRequest,
): value is ConversationResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const response = value as Partial<ConversationResponse>;

  return (
    response.conversationId === request.conversationId &&
    response.requestId === request.requestId &&
    response.sessionId === request.sessionId &&
    isConversationMessage(response.message) &&
    response.message.role === 'assistant'
  );
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}
