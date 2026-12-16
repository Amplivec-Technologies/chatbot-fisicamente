import {
  createConversationClient,
  type ConversationClient,
} from './conversation-api';

const MAX_TEXTAREA_HEIGHT = 144;

interface ChatElements {
  form: HTMLFormElement;
  input: HTMLTextAreaElement;
  messageList: HTMLElement;
  newConversation: HTMLButtonElement;
  characterCount: HTMLElement;
  error: HTMLElement;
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
  author.textContent = role === 'user' ? 'Vos' : 'Asistente Fisicamente';
  bubble.className = 'message-bubble';
  paragraph.textContent = text;
  bubble.append(paragraph);
  content.append(author, bubble);

  if (role === 'assistant') {
    const avatar = root.createElement('div');
    avatar.className = 'avatar';
    avatar.ariaHidden = 'true';
    avatar.textContent = 'F';
    message.append(avatar);
  }

  message.append(content);

  return message;
}

function scrollToLatest(messageList: HTMLElement): void {
  messageList.scrollTo({ top: messageList.scrollHeight, behavior: 'smooth' });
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
    form: getRequiredElement(root, '#message-form'),
    input: getRequiredElement(root, '#message-input'),
    messageList: getRequiredElement(root, '#message-list'),
    newConversation: getRequiredElement(root, '#new-conversation'),
    characterCount: getRequiredElement(root, '#character-count'),
    error: getRequiredElement(root, '#message-error'),
    submit: getRequiredElement(root, '#message-form button[type="submit"]'),
  };

  const previousMessages = client.getMessages();

  for (const message of previousMessages) {
    elements.messageList.append(
      createMessage(root, message.content, message.role),
    );
  }

  if (previousMessages.length > 0) {
    scrollToLatest(elements.messageList);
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
    const userMessage = createMessage(root, messageText, 'user');
    elements.messageList.append(userMessage);
    elements.input.value = '';
    elements.characterCount.textContent = '0';
    elements.input.disabled = true;
    elements.newConversation.disabled = true;
    elements.submit.disabled = true;
    resizeInput(elements.input);
    scrollToLatest(elements.messageList);

    try {
      const response = await client.sendMessage(messageText);
      elements.messageList.append(
        createMessage(root, response.content, response.role),
      );
      scrollToLatest(elements.messageList);
    } catch {
      userMessage.remove();
      elements.input.value = messageText;
      elements.characterCount.textContent = messageText.length.toString();
      resizeInput(elements.input);
      elements.error.textContent =
        'No pudimos enviar tu mensaje. Intentá nuevamente.';
    } finally {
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

  elements.input.addEventListener('input', () => {
    elements.characterCount.textContent =
      elements.input.value.length.toString();
    elements.error.textContent = '';
    elements.input.removeAttribute('aria-invalid');
    resizeInput(elements.input);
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
    elements.input.focus();
  });
}
