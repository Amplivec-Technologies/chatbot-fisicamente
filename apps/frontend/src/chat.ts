import {
  ConversationApiError,
  createConversationClient,
  type ConversationClient,
} from './conversation-api';

const MAX_TEXTAREA_HEIGHT = 144;

interface ChatElements {
  conversation: HTMLElement;
  form: HTMLFormElement;
  input: HTMLTextAreaElement;
  messageList: HTMLElement;
  newConversation: HTMLButtonElement;
  processing: HTMLElement;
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

function scrollToLatest(conversation: HTMLElement): void {
  conversation.scrollTo({ top: conversation.scrollHeight });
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
    starters: getRequiredElement(root, '#conversation-starters'),
    characterCount: getRequiredElement(root, '#character-count'),
    error: getRequiredElement(root, '#message-error'),
    retry: getRequiredElement(root, '#retry-message'),
    submit: getRequiredElement(root, '#message-form button[type="submit"]'),
  };
  let failedMessageText: string | null = client.getPendingMessage();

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
    scrollToLatest(elements.conversation);
  }

  if (failedMessageText !== null) {
    elements.starters.hidden = true;
  }

  const submitMessage = async (): Promise<void> => {
    const messageText = elements.input.value.trim();

    if (messageText.length === 0 || elements.submit.disabled) {
      if (elements.submit.disabled) {
        return;
      }

      elements.error.textContent = 'Escribí un mensaje antes de enviarlo.';
      elements.input.setAttribute('aria-invalid', 'true');
      elements.input.focus();

      return;
    }

    elements.error.textContent = '';
    elements.input.removeAttribute('aria-invalid');
    const retryingPendingRequest = failedMessageText === messageText;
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
    scrollToLatest(elements.conversation);

    try {
      const response = retryingPendingRequest
        ? await client.retryLastMessage()
        : await client.sendMessage(messageText);
      elements.messageList.append(
        createMessage(root, response.content, response.role),
      );
      scrollToLatest(elements.conversation);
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
    } finally {
      elements.processing.hidden = true;
      elements.input.disabled = false;
      elements.newConversation.disabled = false;
      elements.submit.disabled = false;
      elements.input.focus();
    }
  };

  const retryMessage = async (): Promise<void> => {
    if (failedMessageText === null || elements.submit.disabled) {
      return;
    }

    const messageText = failedMessageText;
    const userMessage = createMessage(root, messageText, 'user');
    elements.messageList.append(userMessage);
    elements.input.value = '';
    elements.characterCount.textContent = '0';
    elements.error.textContent = '';
    elements.input.disabled = true;
    elements.newConversation.disabled = true;
    elements.submit.disabled = true;
    elements.retry.hidden = true;
    elements.processing.hidden = false;
    resizeInput(elements.input);
    scrollToLatest(elements.conversation);

    try {
      const response = await client.retryLastMessage();
      elements.messageList.append(
        createMessage(root, response.content, response.role),
      );
      failedMessageText = null;
      scrollToLatest(elements.conversation);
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
    } finally {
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
    void retryMessage();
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
    elements.conversation.scrollTo({ top: 0 });
    elements.input.focus();
  });
}
