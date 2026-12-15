import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createConversationClient } from './conversation-api';

describe('conversation API client', () => {
  beforeEach(() => {
    vi.stubGlobal('crypto', { randomUUID: vi.fn() });
    vi.mocked(crypto.randomUUID)
      .mockReturnValueOnce('00000000-0000-4000-8000-000000000001')
      .mockReturnValueOnce('00000000-0000-4000-8000-000000000002')
      .mockReturnValue('00000000-0000-4000-8000-000000000003');
  });

  it('posts the HTTP contract and returns the assistant message', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        conversationId: '00000000-0000-4000-8000-000000000001',
        message: { content: 'Respuesta', role: 'assistant' },
        metadata: {},
        requestId: '00000000-0000-4000-8000-000000000003',
        sessionId: '00000000-0000-4000-8000-000000000002',
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = createConversationClient('https://api.example.com');

    await expect(client.sendMessage('Hola')).resolves.toEqual({
      content: 'Respuesta',
      role: 'assistant',
    });
    expect(fetchMock).toHaveBeenCalledWith('https://api.example.com', {
      body: JSON.stringify({
        conversationId: '00000000-0000-4000-8000-000000000001',
        message: 'Hola',
        requestId: '00000000-0000-4000-8000-000000000003',
        sessionId: '00000000-0000-4000-8000-000000000002',
      }),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    });
  });

  it('rejects unsuccessful and incompatible responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 500 }))
        .mockResolvedValueOnce(Response.json({ message: 'invalid' })),
    );
    const client = createConversationClient('https://api.example.com');

    await expect(client.sendMessage('Hola')).rejects.toThrow(
      'La API respondió con estado 500',
    );
    await expect(client.sendMessage('Hola otra vez')).rejects.toThrow(
      'La API devolvió una respuesta inválida',
    );
  });
});
