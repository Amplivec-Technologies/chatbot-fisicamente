import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initializeChat } from './chat';
import type { ConversationClient } from './conversation-api';

const chatMarkup = `
  <form id="message-form">
    <textarea id="message-input" maxlength="600"></textarea>
    <button type="submit">Enviar</button>
    <button id="new-conversation" type="button">Nueva conversación</button>
    <span id="character-count">0</span>
    <p id="message-error"></p>
  </form>
  <div id="message-list"></div>
`;

function createClient(): ConversationClient {
  return {
    getMessages: vi.fn().mockReturnValue([]),
    sendMessage: vi.fn().mockResolvedValue({
      content: 'Respuesta desde la API',
      role: 'assistant',
    }),
    startNewConversation: vi.fn(),
  };
}

describe('chat interface', () => {
  beforeEach(() => {
    document.body.innerHTML = chatMarkup;
    Element.prototype.scrollTo = vi.fn();
  });

  it('sends the user message and displays the API response', async () => {
    const client = createClient();
    initializeChat(document, client);
    const form = document.querySelector<HTMLFormElement>('#message-form');
    const input = document.querySelector<HTMLTextAreaElement>('#message-input');

    input!.value = '¿Cuáles son los horarios?';
    form!.requestSubmit();

    expect(document.querySelector('[data-role="user"]')?.textContent).toContain(
      '¿Cuáles son los horarios?',
    );
    expect(input!.value).toBe('');

    await vi.waitFor(() => {
      expect(
        document.querySelector('[data-role="assistant"]')?.textContent,
      ).toContain('Respuesta desde la API');
    });
    expect(client.sendMessage).toHaveBeenCalledWith(
      '¿Cuáles son los horarios?',
    );
  });

  it('shows an accessible error when the API request fails', async () => {
    const client: ConversationClient = {
      getMessages: vi.fn().mockReturnValue([]),
      sendMessage: vi.fn().mockRejectedValue(new Error('Network error')),
      startNewConversation: vi.fn(),
    };
    initializeChat(document, client);
    const form = document.querySelector<HTMLFormElement>('#message-form');
    const input = document.querySelector<HTMLTextAreaElement>('#message-input');

    input!.value = 'Hola';
    form!.requestSubmit();

    await vi.waitFor(() => {
      expect(document.querySelector('#message-error')?.textContent).toBe(
        'No pudimos enviar tu mensaje. Intentá nuevamente.',
      );
    });
    expect(input!.disabled).toBe(false);
    expect(input!.value).toBe('Hola');
    expect(document.querySelector('[data-role="user"]')).toBeNull();
  });

  it('does not send an empty message and exposes an accessible error', () => {
    const client = createClient();
    initializeChat(document, client);
    const form = document.querySelector<HTMLFormElement>('#message-form');
    const input = document.querySelector<HTMLTextAreaElement>('#message-input');

    form!.requestSubmit();

    expect(document.querySelector('#message-error')?.textContent).toBe(
      'Escribí un mensaje antes de enviarlo.',
    );
    expect(input!.getAttribute('aria-invalid')).toBe('true');
    expect(document.querySelector('[data-role="user"]')).toBeNull();
    expect(client.sendMessage).not.toHaveBeenCalled();
  });

  it('updates the character count while typing', () => {
    initializeChat(document, createClient());
    const input = document.querySelector<HTMLTextAreaElement>('#message-input');

    input!.value = 'Hola';
    input!.dispatchEvent(new InputEvent('input', { bubbles: true }));

    expect(document.querySelector('#character-count')?.textContent).toBe('4');
  });

  it('sends with Enter and preserves Shift + Enter for multiline messages', () => {
    initializeChat(document, createClient());
    const input = document.querySelector<HTMLTextAreaElement>('#message-input');
    input!.value = 'Primera línea';

    input!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true }),
    );
    expect(document.querySelector('[data-role="user"]')).toBeNull();

    input!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(document.querySelector('[data-role="user"]')?.textContent).toContain(
      'Primera línea',
    );
  });

  it('restores stored messages and starts a clean conversation', () => {
    const client = createClient();
    vi.mocked(client.getMessages).mockReturnValue([
      { content: 'Pregunta guardada', role: 'user' },
      { content: 'Respuesta guardada', role: 'assistant' },
    ]);
    initializeChat(document, client);

    expect(document.querySelectorAll('[data-role]')).toHaveLength(2);
    document.querySelector<HTMLButtonElement>('#new-conversation')!.click();

    expect(client.startNewConversation).toHaveBeenCalledOnce();
    expect(document.querySelectorAll('[data-role]')).toHaveLength(0);
  });
});
