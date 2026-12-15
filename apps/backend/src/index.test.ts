import { describe, expect, it } from 'vitest';

import { handleRequest, type Env } from './index';

const env: Env = {
  ALLOWED_ORIGIN: 'http://localhost:5173',
};

describe('handleRequest', () => {
  it('returns the fixed response for a JSON POST request', async () => {
    const request = new Request('https://api.example.com/', {
      body: JSON.stringify({ message: 'Hello' }),
      headers: {
        'Content-Type': 'application/json',
        Origin: env.ALLOWED_ORIGIN,
      },
      method: 'POST',
    });

    const response = await handleRequest(request, env);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('Hola Pepito');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(
      env.ALLOWED_ORIGIN,
    );
  });

  it('handles CORS preflight requests', async () => {
    const request = new Request('https://api.example.com/', {
      headers: { Origin: env.ALLOWED_ORIGIN },
      method: 'OPTIONS',
    });

    const response = await handleRequest(request, env);

    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Methods')).toBe(
      'POST, OPTIONS',
    );
    expect(response.headers.get('Access-Control-Allow-Headers')).toBe(
      'Content-Type',
    );
  });

  it('rejects malformed JSON', async () => {
    const request = new Request('https://api.example.com/', {
      body: '{',
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    });

    const response = await handleRequest(request, env);

    expect(response.status).toBe(400);
    expect(await response.text()).toBe('Invalid JSON');
  });

  it('requires a JSON content type', async () => {
    const request = new Request('https://api.example.com/', {
      body: 'Hello',
      headers: { 'Content-Type': 'text/plain' },
      method: 'POST',
    });

    const response = await handleRequest(request, env);

    expect(response.status).toBe(415);
  });

  it('rejects unsupported methods', async () => {
    const response = await handleRequest(
      new Request('https://api.example.com/'),
      env,
    );

    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('POST, OPTIONS');
  });
});
