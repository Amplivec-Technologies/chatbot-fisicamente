import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  consumeProviderAllowance,
  ProviderUsageLimiter,
} from './provider-usage-limiter';

describe('ProviderUsageLimiter', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['groq', 30],
    ['openai', 20],
    ['anthropic', 10],
  ] as const)(
    'enforces the strict %s policy within each window',
    async (provider, limit) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-16T00:00:00Z'));
      const limiter = new ProviderUsageLimiter(createState());

      for (let request = 0; request < limit; request += 1) {
        const response = await limiter.fetch(
          new Request(`https://provider-usage.internal/${provider}`, {
            method: 'POST',
          }),
        );

        await expect(response.json()).resolves.toEqual({ success: true });
      }

      const rejected = await limiter.fetch(
        new Request(`https://provider-usage.internal/${provider}`, {
          method: 'POST',
        }),
      );
      await expect(rejected.json()).resolves.toEqual({ success: false });

      vi.advanceTimersByTime(60_000);
      const nextWindow = await limiter.fetch(
        new Request(`https://provider-usage.internal/${provider}`, {
          method: 'POST',
        }),
      );
      await expect(nextWindow.json()).resolves.toEqual({ success: true });
    },
  );

  it('does not expose a public operation for unknown providers', async () => {
    const limiter = new ProviderUsageLimiter(createState());
    const response = await limiter.fetch(
      new Request('https://provider-usage.internal/unknown', {
        method: 'POST',
      }),
    );

    expect(response.status).toBe(404);
  });

  it('prevents a boundary burst across a rolling minute', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-16T00:00:00Z'));
    const limiter = new ProviderUsageLimiter(createState());

    expect(await consume(limiter, 'groq')).toBe(true);
    vi.advanceTimersByTime(59_999);

    for (let request = 1; request < 30; request += 1) {
      expect(await consume(limiter, 'groq')).toBe(true);
    }

    vi.advanceTimersByTime(1);
    expect(await consume(limiter, 'groq')).toBe(true);
    expect(await consume(limiter, 'groq')).toBe(false);
  });
});

describe('consumeProviderAllowance', () => {
  it.each([
    ['a rejected request', () => Promise.reject(new Error('unavailable'))],
    [
      'a non-success response',
      () => Promise.resolve(new Response(null, { status: 503 })),
    ],
    [
      'an invalid response',
      () => Promise.resolve(Response.json({ allowed: true })),
    ],
  ])('fails closed for %s', async (_scenario, response) => {
    const namespace = createNamespace(response);

    await expect(consumeProviderAllowance(namespace, 'groq')).rejects.toThrow();
  });
});

async function consume(
  limiter: ProviderUsageLimiter,
  provider: 'groq' | 'openai',
): Promise<boolean> {
  const response = await limiter.fetch(
    new Request(`https://provider-usage.internal/${provider}`, {
      method: 'POST',
    }),
  );

  return (await response.json<{ success: boolean }>()).success;
}

function createNamespace(
  response: () => Promise<Response>,
): DurableObjectNamespace {
  return {
    get: () => ({ fetch: response }),
    idFromName: () => ({}) as DurableObjectId,
  } as unknown as DurableObjectNamespace;
}

function createState(): DurableObjectState {
  const values = new Map<string, unknown>();
  const transaction = {
    get: async <T>(key: string): Promise<T | undefined> =>
      values.get(key) as T | undefined,
    put: async (key: string, value: unknown): Promise<void> => {
      values.set(key, value);
    },
  };

  return {
    storage: {
      transaction: async <T>(
        callback: (transaction: DurableObjectTransaction) => Promise<T>,
      ): Promise<T> =>
        callback(transaction as unknown as DurableObjectTransaction),
    },
  } as unknown as DurableObjectState;
}
