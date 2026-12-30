import {
  ConversationApiError,
  createConversationClient,
  type ConversationClient,
  type ProviderCatalog,
  type ProviderSelection,
} from './conversation-api';

const MAX_TEXTAREA_HEIGHT = 144;
const PROVIDER_LABELS = [
  ['groq', 'Groq'],
  ['openai', 'OpenAI'],
  ['anthropic', 'Anthropic'],
] as const;

interface ChatElements {
  conversation: HTMLElement;
  form: HTMLFormElement;
  input: HTMLTextAreaElement;
  messageList: HTMLElement;
  newConversation: HTMLButtonElement;
  processing: HTMLElement;
  provider: HTMLSelectElement;
  providerStatus: HTMLElement;
  starters: HTMLElement;
  characterCount: HTMLElement;
  error: HTMLElement;
  retry: HTMLButtonElement;
  submit: HTMLButtonElement;
}

function getRequiredElement<T extends HTMLElement>(
  root: Document,
  selector: string,
): T {
  const element = root.querySelector<T>(selector);

  if (element === null) {
    throw new Error(`No se encontró el elemento requerido: ${selector}`);
  }

  return element;
}

function createMessage(
  root: Document,
  text: string,
  role: 'user' | 'assistant',
): HTMLElement {
  const message = root.createElement('article');
  const content = root.createElement('div');
  const author = root.createElement('p');
  const bubble = root.createElement('div');
  const paragraph = root.createElement('p');

  message.className = `message message--${role}`;
  message.dataset.role = role;
  content.className = 'message-content';
  author.className = 'message-author';
  author.textContent = role === 'user' ? 'Vos' : 'FísicaMente';
  bubble.className = 'message-bubble';
  paragraph.textContent = text;
  bubble.append(paragraph);
  content.append(author, bubble);

  if (role === 'assistant') {
    const avatar = root.createElement('img');
    avatar.className = 'avatar';
    avatar.src = '/favicon.ico';
    avatar.alt = '';
    avatar.width = 67;
    avatar.height = 75;
    message.append(avatar);
  }

  message.append(content);

  return message;
}

function scrollConversation(
  elements: ChatElements,
  position: 'start' | 'end',
): void {
  const { conversation, messageList } = elements;

  if (getComputedStyle(conversation).overflowY === 'visible') {
    if (position === 'start') {
      conversation.parentElement?.scrollTo({ top: 0 });
    } else {
      messageList.lastElementChild?.scrollIntoView({ block: 'start' });
    }

    return;
  }

  conversation.scrollTo({
    top: position === 'start' ? 0 : conversation.scrollHeight,
  });
}

function resizeInput(input: HTMLTextAreaElement): void {
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`;
}

export function initializeChat(
  root: Document,
  client: ConversationClient = createConversationClient(),
): void {
  const elements: ChatElements = {
    conversation: getRequiredElement(root, '#conversation'),
    form: getRequiredElement(root, '#message-form'),
    input: getRequiredElement(root, '#message-input'),
    messageList: getRequiredElement(root, '#message-list'),
    newConversation: getRequiredElement(root, '#new-conversation'),
    processing: getRequiredElement(root, '#message-processing'),
    provider: getRequiredElement(root, '#conversation-provider'),
    providerStatus: getRequiredElement(root, '#provider-status'),
    starters: getRequiredElement(root, '#conversation-starters'),
    characterCount: getRequiredElement(root, '#character-count'),
    error: getRequiredElement(root, '#message-error'),
    retry: getRequiredElement(root, '#retry-message'),
    submit: getRequiredElement(root, '#message-form button[type="submit"]'),
  };
  let failedMessageText: string | null = client.getPendingMessage();
  let catalog: ProviderCatalog | undefined;
  let catalogFailed = false;
  let selectedName = 'groq';
  let submittedSelection: ProviderSelection | undefined;
  let locked = client.isProviderLocked();

  const renderProvider = (): void => {
    const pinned = client.getProvider() ?? submittedSelection;
    elements.provider.replaceChildren();

    if (locked && pinned === undefined) {
      const placeholder = root.createElement('option');
      placeholder.value = '';
      placeholder.disabled = true;
      placeholder.textContent = 'Modelo asignado a esta conversación';
      elements.provider.append(placeholder);
    }

    for (const [name, label] of PROVIDER_LABELS) {
      const model =
        pinned?.name === name
          ? pinned.model
          : catalog?.providers.find((provider) => provider.name === name)
              ?.model;
      const option = root.createElement('option');
      option.value = name;
      option.textContent = model ? `${model} (${label})` : label;
      elements.provider.append(option);
    }

    elements.provider.value = locked ? (pinned?.name ?? '') : selectedName;
    elements.provider.disabled = locked;

    if (locked) {
      elements.providerStatus.textContent =
        'El proveedor y el modelo no se pueden cambiar en el chat.';
    } else if (catalogFailed) {
      elements.providerStatus.textContent =
        'No se pudo cargar la lista de modelos.';
    } else {
      elements.providerStatus.textContent = '';
    }
  };

  const loadProviders = async (): Promise<void> => {
    try {
      catalog = await client.getProviders();
      catalogFailed = false;
    } catch {
      catalogFailed = true;
    }

    renderProvider();
  };

  elements.provider.addEventListener('change', () => {
    if (!locked) {
      selectedName = elements.provider.value;
    }
  });

  renderProvider();
  void loadProviders();

  if (failedMessageText !== null) {
    elements.input.value = failedMessageText;
    elements.characterCount.textContent = failedMessageText.length.toString();
    elements.error.textContent =
      'Hay una consulta pendiente. Podés reintentarla de forma segura.';
    elements.retry.hidden = false;
    resizeInput(elements.input);
  }

  const previousMessages = client.getMessages();

  for (const message of previousMessages) {
    elements.messageList.append(
      createMessage(root, message.content, message.role),
    );
  }

  if (previousMessages.length > 0) {
    elements.starters.hidden = true;
    scrollConversation(elements, 'end');
  }

  if (failedMessageText !== null) {
    elements.starters.hidden = true;
  }

  const submitMessage = async (retry = false): Promise<void> => {
    const messageText = retry ? failedMessageText : elements.input.value.trim();

    if (messageText === null || elements.submit.disabled) {
      return;
    }

    if (messageText.length === 0) {
      elements.error.textContent = 'Escribí un mensaje antes de enviarlo.';
      elements.input.setAttribute('aria-invalid', 'true');
      elements.input.focus();

      return;
    }

    const model = catalog?.providers.find(
      ({ name }) => name === selectedName,
    )?.model;
    const selection =
      !locked && model ? { model, name: selectedName } : undefined;

    if (
      !locked &&
      selection === undefined &&
      (catalog !== undefined || selectedName !== 'groq')
    ) {
      elements.error.textContent =
        'No se pudo determinar el modelo. Podés elegir otro proveedor.';
      elements.provider.focus();

      return;
    }

    elements.error.textContent = '';
    elements.input.removeAttribute('aria-invalid');
    const retryingPendingRequest = retry || failedMessageText === messageText;

    if (!locked) {
      submittedSelection = selection;
    }

    locked = true;
    renderProvider();
    const userMessage = createMessage(root, messageText, 'user');
    elements.starters.hidden = true;
    elements.messageList.append(userMessage);
    elements.input.value = '';
    elements.characterCount.textContent = '0';
    elements.input.disabled = true;
    elements.newConversation.disabled = true;
    elements.submit.disabled = true;
    elements.processing.hidden = false;
    elements.retry.hidden = true;
    resizeInput(elements.input);
    scrollConversation(elements, 'end');

    try {
      const response = retryingPendingRequest
        ? await client.retryLastMessage()
        : selection === undefined
          ? await client.sendMessage(messageText)
          : await client.sendMessage(messageText, selection);
      elements.messageList.append(
        createMessage(root, response.content, response.role),
      );
      scrollConversation(elements, 'end');
      failedMessageText = null;
    } catch (error) {
      userMessage.remove();
      elements.input.value = messageText;
      elements.characterCount.textContent = messageText.length.toString();
      resizeInput(elements.input);
      const apiError =
        error instanceof ConversationApiError ? error : undefined;
      elements.error.textContent =
        apiError?.message ??
        'No pudimos enviar tu mensaje. Intentá nuevamente.';
      failedMessageText = apiError?.retryable ? messageText : null;
      elements.retry.hidden = failedMessageText === null;

      if (
        apiError?.code === 'provider_selection_unavailable' &&
        !client.isProviderLocked()
      ) {
        locked = false;
        submittedSelection = undefined;
        elements.starters.hidden = false;
        void loadProviders();
      }
    } finally {
      renderProvider();
      elements.processing.hidden = true;
      elements.input.disabled = false;
      elements.newConversation.disabled = false;
      elements.submit.disabled = false;
      elements.input.focus();
    }
  };

  elements.form.addEventListener('submit', (event) => {
    event.preventDefault();
    void submitMessage();
  });

  for (const starter of elements.starters.querySelectorAll<HTMLButtonElement>(
    '[data-conversation-starter]',
  )) {
    starter.addEventListener('click', () => {
      if (elements.submit.disabled) {
        return;
      }

      elements.input.value = starter.textContent?.trim() ?? '';
      elements.characterCount.textContent =
        elements.input.value.length.toString();
      void submitMessage();
    });
  }

  elements.input.addEventListener('input', () => {
    elements.characterCount.textContent =
      elements.input.value.length.toString();
    elements.error.textContent = '';
    elements.input.removeAttribute('aria-invalid');
    failedMessageText = null;
    elements.retry.hidden = true;
    resizeInput(elements.input);
  });

  elements.retry.addEventListener('click', () => {
    void submitMessage(true);
  });

  elements.input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) {
      return;
    }

    event.preventDefault();
    void submitMessage();
  });

  elements.newConversation.addEventListener('click', () => {
    client.startNewConversation();
    locked = false;
    selectedName = catalog?.defaultProvider ?? 'groq';
    submittedSelection = undefined;
    renderProvider();

    if (catalogFailed) {
      void loadProviders();
    }

    for (const message of elements.messageList.querySelectorAll(
      '[data-role]',
    )) {
      message.remove();
    }

    elements.error.textContent = '';
    failedMessageText = null;
    elements.retry.hidden = true;
    elements.input.value = '';
    elements.characterCount.textContent = '0';
    resizeInput(elements.input);
    elements.starters.hidden = false;
    scrollConversation(elements, 'start');
    elements.input.focus();
  });
}
