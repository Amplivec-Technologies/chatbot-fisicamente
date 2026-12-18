import {
  getProviderName,
  requireProviderName,
  type AIProviderName,
} from '../providers/provider-selector';

const PROVIDER_LIMITS: Readonly<Record<AIProviderName, number>> = {
  anthropic: 10,
  groq: 30,
  openai: 20,
};
const WINDOW_MILLISECONDS = 60_000;

export class ProviderUsageLimiter {
  readonly #state: DurableObjectState;

  constructor(state: DurableObjectState) {
    this.#state = state;
  }

  async fetch(request: Request): Promise<Response> {
    const provider = getProviderName(new URL(request.url).pathname.slice(1));

    if (request.method !== 'POST' || provider === undefined) {
      return new Response(null, { status: 404 });
    }

    const success = await this.#consume(PROVIDER_LIMITS[provider]);

    return Response.json({ success });
  }

  async #consume(limit: number): Promise<boolean> {
    return this.#state.storage.transaction(async (transaction) => {
      const now = Date.now();
      const stored =
        (await transaction.get<number[]>('requestTimestamps')) ?? [];
      const requestTimestamps = stored.filter(
        (timestamp) => timestamp > now - WINDOW_MILLISECONDS,
      );

      if (requestTimestamps.length >= limit) {
        return false;
      }

      await transaction.put('requestTimestamps', [...requestTimestamps, now]);

      return true;
    });
  }
}

export async function consumeProviderAllowance(
  namespace: DurableObjectNamespace,
  providerValue: string | undefined,
): Promise<boolean> {
  const provider = requireProviderName(providerValue);
  const id = namespace.idFromName(provider);
  const response = await namespace
    .get(id)
    .fetch(`https://provider-usage.internal/${provider}`, { method: 'POST' });

  if (!response.ok) {
    throw new Error('Provider usage limiter is unavailable');
  }

  const body: unknown = await response.json();

  if (
    typeof body !== 'object' ||
    body === null ||
    typeof (body as { success?: unknown }).success !== 'boolean'
  ) {
    throw new Error('Provider usage limiter returned an invalid response');
  }

  return (body as { success: boolean }).success;
}
