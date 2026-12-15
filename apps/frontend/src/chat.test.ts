import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initializeChat } from './chat';

const chatMarkup = `
  <form id="message-form">
    <textarea id="message-input" maxlength="600"></textarea>
    <button type="submit">Enviar</button>
    <span id="character-count">0</span>
    <p id="message-error"></p>
  </form>
  <div id="message-list"></div>
`;

describe('chat interface', () => {
  beforeEach(() => {
    document.body.innerHTML = chatMarkup;
    Element.prototype.scrollTo = vi.fn();
    initializeChat(document);
  });

  it('adds the user message and the local assistant response', () => {
    vi.useFakeTimers();
    const form = document.querySelector<HTMLFormElement>('#message-form');
    const input = document.querySelector<HTMLTextAreaElement>('#message-input');

    input!.value = '¿Cuáles son los horarios?';
    form!.requestSubmit();

    expect(document.querySelector('[data-role="user"]')?.textContent).toContain(
      '¿Cuáles son los horarios?',
    );
    expect(input!.value).toBe('');

    vi.runAllTimers();

    expect(
      document.querySelector('[data-role="assistant"]')?.textContent,
    ).toContain('Recibí tu consulta');
    vi.useRealTimers();
  });

  it('does not send an empty message and exposes an accessible error', () => {
    const form = document.querySelector<HTMLFormElement>('#message-form');
    const input = document.querySelector<HTMLTextAreaElement>('#message-input');

    form!.requestSubmit();

    expect(document.querySelector('#message-error')?.textContent).toBe(
      'Escribí un mensaje antes de enviarlo.',
    );
    expect(input!.getAttribute('aria-invalid')).toBe('true');
    expect(document.querySelector('[data-role="user"]')).toBeNull();
  });

  it('updates the character count while typing', () => {
    const input = document.querySelector<HTMLTextAreaElement>('#message-input');

    input!.value = 'Hola';
    input!.dispatchEvent(new InputEvent('input', { bubbles: true }));

    expect(document.querySelector('#character-count')?.textContent).toBe('4');
  });

  it('sends with Enter and preserves Shift + Enter for multiline messages', () => {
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
});
