import { ChatCompletionsProvider } from './chat-completions-provider';

const OPENAI_CHAT_COMPLETIONS_URL =
  'https://api.openai.com/v1/chat/completions';

export interface OpenAIProviderConfig {
  apiKey: string;
  maxCompletionTokens?: number;
  model: string;
  temperature?: number;
}

export class OpenAIProvider extends ChatCompletionsProvider {
  constructor(config: OpenAIProviderConfig, fetcher: typeof fetch = fetch) {
    super(
      {
        ...config,
        endpoint: OPENAI_CHAT_COMPLETIONS_URL,
        instructionRole: 'developer',
        providerName: 'openai',
        store: false,
      },
      fetcher,
    );
  }
}
