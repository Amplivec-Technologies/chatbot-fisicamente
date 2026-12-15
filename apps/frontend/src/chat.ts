const ASSISTANT_DELAY = 700;
const MAX_TEXTAREA_HEIGHT = 144;

interface ChatElements {
  form: HTMLFormElement;
  input: HTMLTextAreaElement;
  messageList: HTMLElement;
  characterCount: HTMLElement;
  error: HTMLElement;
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

export function initializeChat(root: Document): void {
  const elements: ChatElements = {
    form: getRequiredElement(root, '#message-form'),
    input: getRequiredElement(root, '#message-input'),
    messageList: getRequiredElement(root, '#message-list'),
    characterCount: getRequiredElement(root, '#character-count'),
    error: getRequiredElement(root, '#message-error'),
  };

  const submitMessage = (): void => {
    const messageText = elements.input.value.trim();

    if (messageText.length === 0) {
      elements.error.textContent = 'Escribí un mensaje antes de enviarlo.';
      elements.input.setAttribute('aria-invalid', 'true');
      elements.input.focus();

      return;
    }

    elements.error.textContent = '';
    elements.input.removeAttribute('aria-invalid');
    elements.messageList.append(createMessage(root, messageText, 'user'));
    elements.input.value = '';
    elements.characterCount.textContent = '0';
    resizeInput(elements.input);
    scrollToLatest(elements.messageList);

    window.setTimeout(() => {
      const response = createMessage(
        root,
        'Recibí tu consulta. La conexión con el asistente estará disponible muy pronto.',
        'assistant',
      );

      elements.messageList.append(response);
      scrollToLatest(elements.messageList);
    }, ASSISTANT_DELAY);
  };

  elements.form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitMessage();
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
    submitMessage();
  });
}
