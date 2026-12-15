export type ConversationMessageRole = 'assistant' | 'user';

export interface ConversationMessage {
  content: string;
  role: ConversationMessageRole;
}

interface ConversationRequest {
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

export interface ConversationClient {
  sendMessage(message: string): Promise<ConversationMessage>;
}

export function createConversationClient(
  apiUrl = import.meta.env.VITE_API_URL,
): ConversationClient {
  if (typeof apiUrl !== 'string' || apiUrl.trim().length === 0) {
    throw new Error('VITE_API_URL no está configurada');
  }

  const conversationId = crypto.randomUUID();
  const sessionId = crypto.randomUUID();

  return {
    async sendMessage(message: string): Promise<ConversationMessage> {
      const request: ConversationRequest = {
        conversationId,
        message,
        requestId: crypto.randomUUID(),
        sessionId,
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

      return body.message;
    },
  };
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
    typeof response.message?.content === 'string' &&
    response.message.content.trim().length > 0 &&
    response.message.role === 'assistant'
  );
}
