import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createConversationClient,
  type ProviderSelection,
} from './conversation-api';

interface PostedRequest {
  context: {
    conversationId: string;
    messages: Array<{ content: string; role: string }>;
    sessionId: string;
  };
  conversationId: string;
  message: string;
  provider?: ProviderSelection;
  requestId: string;
  sessionId: string;
}

describe('conversation API client', () => {
  let uuidCounter: number;

  beforeEach(() => {
    uuidCounter = 0;
    window.sessionStorage.clear();
    vi.stubGlobal('crypto', {
      randomUUID: vi.fn(() => createUuid((uuidCounter += 1))),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends prior messages chronologically and stores successful exchanges', async () => {
    const requests: PostedRequest[] = [];
    vi.stubGlobal(
      'fetch',
      createSuccessfulFetch(requests, [
        'Primera respuesta',
        'Segunda respuesta',
      ]),
    );
    const client = createConversationClient('https://api.example.com');

    await client.sendMessage('Primera pregunta');
    await client.sendMessage('Segunda pregunta');

    expect(requests[0].context.messages).toEqual([]);
    expect(requests[1].context.messages).toEqual([
      { content: 'Primera pregunta', role: 'user' },
      { content: 'Primera respuesta', role: 'assistant' },
    ]);
    expect(requests[1].conversationId).toBe(requests[0].conversationId);
    expect(requests[1].sessionId).toBe(requests[0].sessionId);
    expect(client.getMessages()).toEqual([
      { content: 'Primera pregunta', role: 'user' },
      { content: 'Primera respuesta', role: 'assistant' },
      { content: 'Segunda pregunta', role: 'user' },
      { content: 'Segunda respuesta', role: 'assistant' },
    ]);
  });

  it('restores the active conversation after a page reload', async () => {
    const requests: PostedRequest[] = [];
    vi.stubGlobal(
      'fetch',
      createSuccessfulFetch(requests, ['Respuesta previa', 'Respuesta nueva']),
    );
    const firstClient = createConversationClient('https://api.example.com');
    await firstClient.sendMessage('Pregunta previa');

    const reloadedClient = createConversationClient('https://api.example.com');
    await reloadedClient.sendMessage('Pregunta nueva');

    expect(reloadedClient.getMessages()).toEqual([
      { content: 'Pregunta previa', role: 'user' },
      { content: 'Respuesta previa', role: 'assistant' },
      { content: 'Pregunta nueva', role: 'user' },
      { content: 'Respuesta nueva', role: 'assistant' },
    ]);
    expect(requests[1].conversationId).toBe(requests[0].conversationId);
    expect(requests[1].sessionId).toBe(requests[0].sessionId);
  });

  it('allows changing an unconfigured provider in the same conversation', async () => {
    const requests: PostedRequest[] = [];
    const succeed = createSuccessfulFetch(requests, ['unused', 'Respuesta']);
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(async (_url, request) => {
        requests.push(JSON.parse(request?.body as string) as PostedRequest);

        return Response.json(
          {
            error: { code: 'provider_selection_unavailable', retryable: false },
          },
          { status: 422 },
        );
      })
      .mockImplementation(succeed);

    vi.stubGlobal('fetch', fetchMock);
    const client = createConversationClient('https://api.example.com');

    await expect(
      client.sendMessage('Pregunta', { name: 'openai', model: 'openai-model' }),
    ).rejects.toMatchObject({ code: 'provider_selection_unavailable' });

    expect(client.isProviderLocked()).toBe(false);
    expect(client.getProvider()).toBeUndefined();

    const selected = { name: 'groq', model: 'groq-model' };
    await client.sendMessage('Pregunta', selected);

    expect(requests[1].conversationId).toBe(requests[0].conversationId);
    expect(requests[1].provider).toEqual(selected);
    expect(client.isProviderLocked()).toBe(true);
  });

  it('starts an isolated conversation while preserving the browser session', async () => {
    const requests: PostedRequest[] = [];
    vi.stubGlobal(
      'fetch',
      createSuccessfulFetch(requests, [
        'Respuesta anterior',
        'Respuesta nueva',
      ]),
    );
    const client = createConversationClient('https://api.example.com');
    await client.sendMessage('Pregunta anterior');

    client.startNewConversation();
    expect(client.getMessages()).toEqual([]);
    await client.sendMessage('Pregunta nueva');

    expect(requests[1].context.messages).toEqual([]);
    expect(requests[1].conversationId).not.toBe(requests[0].conversationId);
    expect(requests[1].sessionId).toBe(requests[0].sessionId);
  });

  it('limits the context sent to the API to the most recent messages', async () => {
    const messages = Array.from({ length: 25 }, (_, index) => ({
      content: `Message ${index}`,
      role: index % 2 === 0 ? 'user' : 'assistant',
    }));
    window.sessionStorage.setItem(
      'fisicamente.conversation.v1',
      JSON.stringify({
        conversationId: createUuid(100),
        messages,
        sessionId: createUuid(101),
      }),
    );
    const requests: PostedRequest[] = [];
    vi.stubGlobal('fetch', createSuccessfulFetch(requests, ['Respuesta']));
    const client = createConversationClient('https://api.example.com');

    await client.sendMessage('Nueva pregunta');

    expect(requests[0].context.messages).toEqual(messages.slice(-19));
    expect(requests[0].context.messages[0].role).toBe('user');
  });

  it('does not add failed messages to the conversation context', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 500 })),
    );
    const client = createConversationClient('https://api.example.com');

    await expect(client.sendMessage('Mensaje sin respuesta')).rejects.toThrow(
      'No pudimos procesar tu consulta en este momento.',
    );
    expect(client.getMessages()).toEqual([]);
  });

  it('rejects incompatible responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({})));
    const client = createConversationClient('https://api.example.com');

    await expect(client.sendMessage('Hola')).rejects.toThrow(
      'La API devolvió una respuesta inválida.',
    );
  });

  it('retries with the same request identifier after a retryable error', async () => {
    const requests: PostedRequest[] = [];
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        const request = JSON.parse(init?.body as string) as PostedRequest;
        requests.push(request);

        if (requests.length === 1) {
          return Response.json(
            {
              error: {
                code: 'provider_unavailable',
                message: 'Internal message is not displayed',
                retryable: true,
              },
            },
            { status: 503 },
          );
        }

        return Response.json({
          conversationId: request.conversationId,
          message: { content: 'Respuesta recuperada', role: 'assistant' },
          requestId: request.requestId,
          sessionId: request.sessionId,
        });
      },
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = createConversationClient('https://api.example.com');

    await expect(client.sendMessage('Hola')).rejects.toMatchObject({
      code: 'provider_unavailable',
      retryable: true,
    });
    await expect(client.retryLastMessage()).resolves.toEqual({
      content: 'Respuesta recuperada',
      role: 'assistant',
    });

    expect(requests[1].requestId).toBe(requests[0].requestId);
    expect(client.getMessages()).toEqual([
      { content: 'Hola', role: 'user' },
      { content: 'Respuesta recuperada', role: 'assistant' },
    ]);
  });

  it('prevents simultaneous sends at the client boundary', async () => {
    let resolveResponse!: (response: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveResponse = resolve;
          }),
      ),
    );
    const client = createConversationClient('https://api.example.com');
    const first = client.sendMessage('Primero');

    await expect(client.sendMessage('Segundo')).rejects.toMatchObject({
      code: 'request_in_progress',
    });
    const request = JSON.parse(
      vi.mocked(fetch).mock.calls[0][1]?.body as string,
    ) as PostedRequest;
    resolveResponse(
      Response.json({
        conversationId: request.conversationId,
        message: { content: 'Respuesta', role: 'assistant' },
        requestId: request.requestId,
        sessionId: request.sessionId,
      }),
    );
    await first;
  });

  it('restores a retryable request identifier after a page reload', async () => {
    const requests: PostedRequest[] = [];
    const failedFetch = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        requests.push(JSON.parse(init?.body as string) as PostedRequest);
        throw new Error('connection lost');
      },
    );
    vi.stubGlobal('fetch', failedFetch);
    const firstClient = createConversationClient('https://api.example.com');
    await expect(
      firstClient.sendMessage('Pregunta pendiente'),
    ).rejects.toMatchObject({ retryable: true });

    vi.stubGlobal(
      'fetch',
      createSuccessfulFetch(requests, ['unused', 'Respuesta recuperada']),
    );
    const reloadedClient = createConversationClient('https://api.example.com');

    expect(reloadedClient.getPendingMessage()).toBe('Pregunta pendiente');
    await reloadedClient.retryLastMessage();
    expect(requests[1].requestId).toBe(requests[0].requestId);
  });
});

function createSuccessfulFetch(requests: PostedRequest[], responses: string[]) {
  return vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    const request = JSON.parse(init?.body as string) as PostedRequest;
    const content = responses[requests.length];
    requests.push(request);

    return Response.json({
      conversationId: request.conversationId,
      message: { content, role: 'assistant' },
      requestId: request.requestId,
      sessionId: request.sessionId,
    });
  });
}

function createUuid(
  value: number,
): `${string}-${string}-${string}-${string}-${string}` {
  return `00000000-0000-4000-8000-${value.toString().padStart(12, '0')}`;
}
