import { ChatCompletionsProvider } from './chat-completions-provider';

const GROQ_CHAT_COMPLETIONS_URL =
  'https://api.groq.com/openai/v1/chat/completions';

export interface GroqProviderConfig {
  apiKey: string;
  maxCompletionTokens?: number;
  model: string;
  temperature?: number;
}

export class GroqProvider extends ChatCompletionsProvider {
  constructor(config: GroqProviderConfig, fetcher: typeof fetch = fetch) {
    super(
      {
        ...config,
        endpoint: GROQ_CHAT_COMPLETIONS_URL,
        instructionRole: 'system',
        providerName: 'groq',
      },
      fetcher,
    );
  }
}
