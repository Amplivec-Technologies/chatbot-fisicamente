export type ConversationMessageRole = 'assistant' | 'user';

export interface ConversationMessage {
  content: string;
  role: ConversationMessageRole;
}

export interface ProviderSelection {
  model: string;
  name: string;
}

export interface ProviderCatalog {
  defaultProvider: string;
  providers: Array<{ model: string | null; name: string }>;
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
  provider?: ProviderSelection;
  requestId: string;
  sessionId: string;
}

interface ConversationResponse {
  conversationId: string;
  message: ConversationMessage;
  metadata?: { provider?: ProviderSelection };
  requestId: string;
  sessionId: string;
}

interface ConversationState {
  conversationId: string;
  messages: ConversationMessage[];
  pendingRequest?: ConversationRequest;
  provider?: ProviderSelection;
  providerLocked?: boolean;
  sessionId: string;
}

export interface ConversationClient {
  getMessages(): readonly ConversationMessage[];
  getPendingMessage(): string | null;
  getProvider(): ProviderSelection | undefined;
  getProviders(): Promise<ProviderCatalog>;
  isProviderLocked(): boolean;
  retryLastMessage(): Promise<ConversationMessage>;
  sendMessage(
    message: string,
    provider?: ProviderSelection,
  ): Promise<ConversationMessage>;
  startNewConversation(): void;
}

export class ConversationApiError extends Error {
  readonly code: string;
  readonly retryAfterSeconds?: number;
  readonly retryable: boolean;
  readonly status?: number;

  constructor(
    code: string,
    message: string,
    options: {
      retryAfterSeconds?: number;
      retryable: boolean;
      status?: number;
    },
  ) {
    super(message);
    this.name = 'ConversationApiError';
    this.code = code;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.retryable = options.retryable;
    this.status = options.status;
  }
}

const MAX_CONTEXT_CHARACTERS = 24_000;
const MAX_CONTEXT_MESSAGES = 20;
const MAX_MESSAGE_LENGTH = 32_000;
const MAX_STORED_MESSAGES = 100;
const STORAGE_KEY = 'fisicamente.conversation.v1';
const REQUEST_TIMEOUT_MILLISECONDS = 100_000;

export function createConversationClient(
  apiUrl = import.meta.env.VITE_API_URL,
  storage: Storage = window.sessionStorage,
): ConversationClient {
  if (typeof apiUrl !== 'string' || apiUrl.trim().length === 0) {
    throw new Error('VITE_API_URL no está configurada');
  }

  let state = loadState(storage) ?? createState();
  let activeRequest = false;
  let pendingRequest = createPendingRequest(state.pendingRequest);
  persistState(storage, state);

  return {
    getMessages(): readonly ConversationMessage[] {
      return state.messages.map((message) => ({ ...message }));
    },

    getPendingMessage(): string | null {
      return pendingRequest?.request.message ?? null;
    },

    getProvider(): ProviderSelection | undefined {
      return state.provider ?? state.pendingRequest?.provider;
    },

    async getProviders(): Promise<ProviderCatalog> {
      const url = new URL('/providers', new URL(apiUrl, window.location.href));
      const response = await fetch(url, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS),
      });
      const body: unknown = await readJson(response);

      if (!response.ok || !isProviderCatalog(body)) {
        throw new Error('No se pudieron cargar los modelos disponibles.');
      }

      return body;
    },

    isProviderLocked,

    async retryLastMessage(): Promise<ConversationMessage> {
      if (pendingRequest === null) {
        throw new ConversationApiError(
          'retry_unavailable',
          'No hay una solicitud pendiente para reintentar.',
          { retryable: false },
        );
      }

      return executeRequest(pendingRequest);
    },

    async sendMessage(
      message: string,
      provider?: ProviderSelection,
    ): Promise<ConversationMessage> {
      if (activeRequest) {
        throw new ConversationApiError(
          'request_in_progress',
          'Ya hay una solicitud en proceso.',
          { retryable: false },
        );
      }

      if (!isProviderLocked() && provider !== undefined) {
        state.provider = { ...provider };
      }

      const selection = state.provider ?? state.pendingRequest?.provider;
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
        ...(state.messages.length === 0 && selection !== undefined
          ? { provider: selection }
          : {}),
        requestId: crypto.randomUUID(),
        sessionId: state.sessionId,
      };

      pendingRequest = { request, userMessage };
      state.providerLocked = true;
      state.provider = selection;
      state.pendingRequest = request;
      persistState(storage, state);

      return executeRequest(pendingRequest);
    },

    startNewConversation(): void {
      pendingRequest = null;
      state = {
        conversationId: crypto.randomUUID(),
        messages: [],
        sessionId: state.sessionId,
      };
      persistState(storage, state);
    },
  };

  function isProviderLocked(): boolean {
    return (
      state.providerLocked === true ||
      state.messages.length > 0 ||
      pendingRequest !== null
    );
  }

  async function executeRequest(pending: {
    request: ConversationRequest;
    userMessage: ConversationMessage;
  }): Promise<ConversationMessage> {
    if (activeRequest) {
      throw new ConversationApiError(
        'request_in_progress',
        'Ya hay una solicitud en proceso.',
        { retryable: false },
      );
    }

    activeRequest = true;

    try {
      const response = await fetch(apiUrl, {
        body: JSON.stringify(pending.request),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS),
      });
      const body: unknown = await readJson(response);

      if (!response.ok) {
        throw createResponseError(response, body);
      }

      if (!isConversationResponse(body, pending.request)) {
        throw new ConversationApiError(
          'invalid_response',
          'La API devolvió una respuesta inválida.',
          { retryable: true, status: response.status },
        );
      }

      state.messages = limitStoredMessages([
        ...state.messages,
        pending.userMessage,
        body.message,
      ]);
      if (isProviderSelection(body.metadata?.provider)) {
        state.provider = body.metadata.provider;
      }

      pendingRequest = null;
      delete state.pendingRequest;
      persistState(storage, state);

      return body.message;
    } catch (error) {
      const normalized = normalizeClientError(error);

      if (!normalized.retryable) {
        pendingRequest = null;
        delete state.pendingRequest;

        if (
          normalized.code === 'provider_selection_unavailable' &&
          state.messages.length === 0
        ) {
          delete state.provider;
          delete state.providerLocked;
        }

        persistState(storage, state);
      }

      throw normalized;
    } finally {
      activeRequest = false;
    }
  }
}

function createPendingRequest(
  request: ConversationRequest | undefined,
): { request: ConversationRequest; userMessage: ConversationMessage } | null {
  return request === undefined
    ? null
    : {
        request,
        userMessage: { content: request.message, role: 'user' },
      };
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function createResponseError(
  response: Response,
  body: unknown,
): ConversationApiError {
  const error = getErrorContract(body);
  const retryAfter = Number(response.headers.get('Retry-After'));
  const code = error?.code ?? 'api_error';

  return new ConversationApiError(code, getUserErrorMessage(code), {
    ...(Number.isFinite(retryAfter) && retryAfter > 0
      ? { retryAfterSeconds: retryAfter }
      : {}),
    retryable: error?.retryable ?? response.status >= 500,
    status: response.status,
  });
}

function normalizeClientError(error: unknown): ConversationApiError {
  if (error instanceof ConversationApiError) {
    return error;
  }

  const timedOut =
    error instanceof Error &&
    (error.name === 'TimeoutError' || error.name === 'AbortError');

  return new ConversationApiError(
    timedOut ? 'request_timeout' : 'network_error',
    timedOut
      ? 'La respuesta está tardando demasiado. Podés reintentar.'
      : 'No pudimos comunicarnos con el servicio. Revisá tu conexión y reintentá.',
    { retryable: true },
  );
}

function getErrorContract(
  value: unknown,
): { code: string; retryable: boolean } | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }

  const error = (value as { error?: unknown }).error;

  if (typeof error !== 'object' || error === null) {
    return null;
  }

  const candidate = error as { code?: unknown; retryable?: unknown };

  return typeof candidate.code === 'string' &&
    typeof candidate.retryable === 'boolean'
    ? { code: candidate.code, retryable: candidate.retryable }
    : null;
}

function getUserErrorMessage(code: string): string {
  switch (code) {
    case 'rate_limit_exceeded':
    case 'provider_rate_limit':
    case 'provider_usage_limit_exceeded':
      return 'Hay muchas consultas en este momento. Esperá un momento y reintentá.';
    case 'provider_quota_exceeded':
      return 'El servicio alcanzó su límite de uso. Intentá más tarde.';
    case 'provider_authentication_failed':
      return 'El proveedor no pudo autenticarse. Iniciá un chat nuevo para elegir otro.';
    case 'provider_selection_unavailable':
      return 'El proveedor o modelo elegido no está disponible. Podés elegir otro.';
    case 'conversation_provider_conflict':
      return 'El proveedor y el modelo de esta conversación no se pueden cambiar.';
    case 'provider_timeout':
      return 'La respuesta está tardando demasiado. Podés reintentar.';
    case 'provider_unavailable':
    case 'persistence_unavailable':
    case 'security_control_unavailable':
      return 'El servicio no está disponible temporalmente. Podés reintentar.';
    case 'request_already_processed':
      return 'La consulta todavía se está procesando. Esperá y reintentá.';
    case 'invalid_request':
      return 'No pudimos procesar la consulta. Revisá el mensaje e intentá nuevamente.';
    default:
      return 'No pudimos procesar tu consulta en este momento.';
  }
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
    state.messages.every(isConversationMessage) &&
    (state.provider === undefined || isProviderSelection(state.provider)) &&
    (state.providerLocked === undefined ||
      typeof state.providerLocked === 'boolean') &&
    (state.pendingRequest === undefined ||
      isPendingRequest(
        state.pendingRequest,
        state.conversationId,
        state.sessionId,
      ))
  );
}

function isPendingRequest(
  value: unknown,
  conversationId: string,
  sessionId: string,
): value is ConversationRequest {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const request = value as Partial<ConversationRequest>;

  return (
    request.conversationId === conversationId &&
    request.sessionId === sessionId &&
    isNonEmptyString(request.requestId) &&
    isNonEmptyString(request.message) &&
    (request.provider === undefined || isProviderSelection(request.provider)) &&
    request.message.length <= MAX_MESSAGE_LENGTH &&
    typeof request.context === 'object' &&
    request.context !== null &&
    request.context.conversationId === conversationId &&
    request.context.sessionId === sessionId &&
    Array.isArray(request.context.messages) &&
    request.context.messages.every(isConversationMessage)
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

function isProviderSelection(value: unknown): value is ProviderSelection {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const provider = value as Partial<ProviderSelection>;

  return isNonEmptyString(provider.name) && isNonEmptyString(provider.model);
}

function isProviderCatalog(value: unknown): value is ProviderCatalog {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const catalog = value as Partial<ProviderCatalog>;

  return (
    isNonEmptyString(catalog.defaultProvider) &&
    Array.isArray(catalog.providers) &&
    catalog.providers.every(
      (option) =>
        isProviderSelection(option) ||
        (option?.model === null && isNonEmptyString(option.name)),
    )
  );
}
