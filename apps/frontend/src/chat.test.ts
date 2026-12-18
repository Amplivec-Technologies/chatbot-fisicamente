import { beforeEach, describe, expect, it, vi } from 'vitest';
import page from '../index.html?raw';
import { initializeChat } from './chat';
import {
  ConversationApiError,
  type ConversationClient,
} from './conversation-api';

const chatMarkup = new DOMParser().parseFromString(page, 'text/html').body
  .innerHTML;

function createClient(): ConversationClient {
  return {
    getMessages: vi.fn().mockReturnValue([]),
    getPendingMessage: vi.fn().mockReturnValue(null),
    getProvider: vi.fn().mockReturnValue(undefined),
    getProviders: vi.fn().mockResolvedValue({
      defaultProvider: 'groq',
      providers: [{ name: 'groq', model: 'test-model' }],
    }),
    isProviderLocked: vi.fn().mockReturnValue(false),
    retryLastMessage: vi.fn().mockResolvedValue({
      content: 'Respuesta reintentada',
      role: 'assistant',
    }),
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

  it('lets the user choose another provider after a rejected first selection', async () => {
    const client = createClient();
    vi.mocked(client.getProviders).mockResolvedValue({
      defaultProvider: 'groq',
      providers: [
        { model: 'groq-model', name: 'groq' },
        { model: 'openai-model', name: 'openai' },
        { model: 'claude-model', name: 'anthropic' },
      ],
    });
    vi.mocked(client.sendMessage).mockRejectedValueOnce(
      new ConversationApiError(
        'provider_selection_unavailable',
        'Podés elegir otro.',
        {
          retryable: false,
        },
      ),
    );
    initializeChat(document, client);
    const select = document.querySelector<HTMLSelectElement>(
      '#conversation-provider',
    )!;
    const form = document.querySelector<HTMLFormElement>('#message-form')!;
    const input =
      document.querySelector<HTMLTextAreaElement>('#message-input')!;

    await vi.waitFor(() =>
      expect(select.options[1].textContent).toBe('OpenAI · openai-model'),
    );
    expect(select.value).toBe('groq');
    expect(select.options).toHaveLength(3);
    select.value = 'openai';
    select.dispatchEvent(new Event('change'));
    input.value = '¿Qué es la fuerza?';
    form.requestSubmit();

    expect(select.disabled).toBe(true);
    await vi.waitFor(() => expect(select.disabled).toBe(false));
    expect(input.value).toBe('¿Qué es la fuerza?');
    expect(document.querySelector('#message-error')?.textContent).toBe(
      'Podés elegir otro.',
    );
    select.value = 'anthropic';
    select.dispatchEvent(new Event('change'));
    form.requestSubmit();

    await vi.waitFor(() =>
      expect(document.querySelector('[data-role="assistant"]')).not.toBeNull(),
    );
    expect(client.sendMessage).toHaveBeenLastCalledWith('¿Qué es la fuerza?', {
      model: 'claude-model',
      name: 'anthropic',
    });
    expect(select.value).toBe('anthropic');
    expect(select.disabled).toBe(true);
    document.querySelector<HTMLButtonElement>('#new-conversation')!.click();
    expect(select.value).toBe('groq');
    expect(select.disabled).toBe(false);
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
    expect(
      document.querySelector('[data-role="assistant"] .message-author')
        ?.textContent,
    ).toBe('FísicaMente');
    expect(client.sendMessage).toHaveBeenCalledWith(
      '¿Cuáles son los horarios?',
    );
  });

  it.each([
    [0, 'Ayudame con un problema'],
    [1, 'Explicame un concepto'],
    [2, 'Proponeme un problema'],
  ])(
    'sends the displayed text for starter %i',
    async (index, expectedMessage) => {
      const client = createClient();
      initializeChat(document, client);

      const starters = document.querySelector<HTMLElement>(
        '#conversation-starters',
      )!;

      const buttons = starters.querySelectorAll<HTMLButtonElement>(
        '[data-conversation-starter]',
      );

      buttons[index].click();

      expect(starters.hidden).toBe(true);
      expect(client.sendMessage).toHaveBeenCalledExactlyOnceWith(
        expectedMessage,
      );

      await vi.waitFor(() => {
        expect(document.querySelectorAll('[data-role]')).toHaveLength(2);
      });
    },
  );

  it('shows an accessible error when the API request fails', async () => {
    const client: ConversationClient = {
      ...createClient(),
      retryLastMessage: vi.fn(),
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

  it('shows processing state and prevents duplicate submissions', async () => {
    let resolveResponse!: (value: {
      content: string;
      role: 'assistant';
    }) => void;
    const client = createClient();
    vi.mocked(client.sendMessage).mockReturnValue(
      new Promise((resolve) => {
        resolveResponse = resolve;
      }),
    );
    initializeChat(document, client);
    const form = document.querySelector<HTMLFormElement>('#message-form')!;
    const input =
      document.querySelector<HTMLTextAreaElement>('#message-input')!;
    input.value = 'Hola';

    form.requestSubmit();
    form.requestSubmit();

    expect(
      document.querySelector<HTMLElement>('#message-processing')?.hidden,
    ).toBe(false);
    expect(client.sendMessage).toHaveBeenCalledOnce();
    resolveResponse({ content: 'Respuesta', role: 'assistant' });
    await vi.waitFor(() => {
      expect(
        document.querySelector<HTMLElement>('#message-processing')?.hidden,
      ).toBe(true);
    });
  });

  it('retries a retryable failure without sending a new message', async () => {
    const client = createClient();
    vi.mocked(client.sendMessage).mockRejectedValue(
      new ConversationApiError(
        'provider_unavailable',
        'El servicio no está disponible temporalmente. Podés reintentar.',
        { retryable: true, status: 503 },
      ),
    );
    initializeChat(document, client);
    const form = document.querySelector<HTMLFormElement>('#message-form')!;
    const input =
      document.querySelector<HTMLTextAreaElement>('#message-input')!;
    input.value = 'Hola';
    form.requestSubmit();

    await vi.waitFor(() => {
      expect(
        document.querySelector<HTMLButtonElement>('#retry-message')?.hidden,
      ).toBe(false);
    });
    document.querySelector<HTMLButtonElement>('#retry-message')!.click();

    await vi.waitFor(() => {
      expect(client.retryLastMessage).toHaveBeenCalledOnce();
    });
    expect(client.sendMessage).toHaveBeenCalledOnce();
    expect(document.querySelectorAll('[data-role="user"]')).toHaveLength(1);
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
    expect(
      document.querySelector<HTMLElement>('#conversation-starters')?.hidden,
    ).toBe(true);
    document.querySelector<HTMLButtonElement>('#new-conversation')!.click();

    expect(client.startNewConversation).toHaveBeenCalledOnce();
    expect(document.querySelectorAll('[data-role]')).toHaveLength(0);
    expect(
      document.querySelector<HTMLElement>('#conversation-starters')?.hidden,
    ).toBe(false);
  });

  it('restores and safely resubmits a pending request', async () => {
    const client = createClient();
    vi.mocked(client.getPendingMessage).mockReturnValue('Pregunta pendiente');

    initializeChat(document, client);

    expect(
      document.querySelector<HTMLButtonElement>('#retry-message')?.hidden,
    ).toBe(false);
    expect(
      document.querySelector<HTMLTextAreaElement>('#message-input')?.value,
    ).toBe('Pregunta pendiente');
    expect(
      document.querySelector<HTMLElement>('#conversation-starters')?.hidden,
    ).toBe(true);

    document.querySelector<HTMLFormElement>('#message-form')!.requestSubmit();
    await vi.waitFor(() => {
      expect(client.retryLastMessage).toHaveBeenCalledOnce();
    });
    expect(client.sendMessage).not.toHaveBeenCalled();
  });
});
