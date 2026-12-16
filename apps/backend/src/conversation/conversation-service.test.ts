import { describe, expect, it, vi } from 'vitest';

import type {
  Conversation,
  ConversationRequest,
  KnowledgeResource,
} from './contracts';
import {
  MAX_PROVIDER_CONTEXT_CHARACTERS,
  MAX_PROVIDER_CONTEXT_MESSAGES,
} from './contracts';
import { ConversationService } from './conversation-service';
import type {
  AIGenerationResponse,
  AIProvider,
  ConversationRepository,
  KnowledgeSource,
} from './ports';

const request: ConversationRequest = {
  conversationId: 'conversation-1',
  message: 'How does gravity work?',
  requestId: 'request-1',
  sessionId: 'session-1',
};

const generation: AIGenerationResponse = {
  content: 'Gravity attracts bodies with mass.',
  provider: {
    model: 'test-model',
    name: 'test-provider',
  },
  tokenUsage: {
    input: 12,
    output: 6,
    total: 18,
  },
};

function createProvider() {
  return {
    generate: vi.fn<AIProvider['generate']>().mockResolvedValue(generation),
  };
}

describe('ConversationService', () => {
  it('composes context, instructions, and knowledge for the provider', async () => {
    const provider = createProvider();
    const firstResource: KnowledgeResource = {
      content: 'Gravity is an interaction between masses.',
      id: 'resource-1',
    };
    const secondResource: KnowledgeResource = {
      content: 'Its classical description comes from Newton.',
      id: 'resource-2',
      metadata: { source: 'physics-notes' },
    };
    const firstSource: KnowledgeSource = {
      retrieve: vi.fn().mockResolvedValue([firstResource]),
    };
    const secondSource: KnowledgeSource = {
      retrieve: vi.fn().mockResolvedValue([secondResource]),
    };

    const service = new ConversationService({
      instructions: {
        content: 'Answer as a physics tutor.',
        version: '2026-12-15',
      },
      knowledgeSources: [firstSource, secondSource],
      provider,
    });

    const response = await service.process({
      ...request,
      context: {
        conversationId: request.conversationId,
        messages: [{ content: 'Let us study forces.', role: 'user' }],
        sessionId: request.sessionId,
      },
    });

    const providerRequest = provider.generate.mock.calls[0][0];

    expect(providerRequest).toEqual({
      conversationId: request.conversationId,
      instructions: {
        content: 'Answer as a physics tutor.',
        version: '2026-12-15',
      },
      knowledge: [firstResource, secondResource],
      messages: [
        { content: 'Let us study forces.', role: 'user' },
        { content: request.message, role: 'user' },
      ],
      requestId: request.requestId,
      sessionId: request.sessionId,
    });
    expect(response).toEqual({
      conversationId: request.conversationId,
      message: { content: generation.content, role: 'assistant' },
      metadata: {
        instructionVersion: '2026-12-15',
        provider: generation.provider,
        tokenUsage: generation.tokenUsage,
      },
      requestId: request.requestId,
      sessionId: request.sessionId,
    });
  });

  it('loads omitted context and persists the completed conversation', async () => {
    const provider = createProvider();
    const storedConversation = createStoredConversation();
    const repository: ConversationRepository = {
      findById: vi.fn().mockResolvedValue(storedConversation),
      save: vi.fn().mockResolvedValue(undefined),
    };

    const service = new ConversationService({
      instructions: { content: 'Be concise.', version: 'v2' },
      provider,
      repository,
    });

    await service.process(request);

    expect(repository.findById).toHaveBeenCalledWith(request.conversationId);
    expect(repository.save).toHaveBeenCalledWith({
      conversationId: request.conversationId,
      lastRequestId: request.requestId,
      messages: [
        ...storedConversation.messages,
        { content: request.message, role: 'user' },
        { content: generation.content, role: 'assistant' },
      ],
      metadata: {
        instructionVersion: 'v2',
        provider: generation.provider,
        tokenUsage: generation.tokenUsage,
      },
      sessionId: request.sessionId,
    });
  });

  it('uses stored history as the authoritative context when available', async () => {
    const provider = createProvider();
    const repository: ConversationRepository = {
      findById: vi.fn().mockResolvedValue(createStoredConversation()),
      save: vi.fn().mockResolvedValue(undefined),
    };

    const service = new ConversationService({
      instructions: { content: 'Be concise.', version: 'v2' },
      provider,
      repository,
    });

    await service.process({
      ...request,
      context: {
        conversationId: request.conversationId,
        messages: [],
        sessionId: request.sessionId,
      },
    });

    expect(repository.findById).toHaveBeenCalledWith(request.conversationId);
    expect(provider.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [
          { content: 'What is a force?', role: 'user' },
          { content: request.message, role: 'user' },
        ],
      }),
    );
  });

  it('does not persist a conversation when generation fails', async () => {
    const provider: AIProvider = {
      generate: vi.fn().mockRejectedValue(new Error('Provider unavailable')),
    };
    const repository: ConversationRepository = {
      findById: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockResolvedValue(undefined),
    };

    const service = new ConversationService({
      instructions: { content: 'Be concise.', version: 'v2' },
      provider,
      repository,
    });

    await expect(service.process(request)).rejects.toThrow(
      'Provider unavailable',
    );
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('rejects invalid identifiers before invoking collaborators', async () => {
    const provider = createProvider();
    const service = new ConversationService({
      instructions: { content: 'Be concise.', version: 'v2' },
      provider,
    });

    await expect(
      service.process({ ...request, requestId: ' ' }),
    ).rejects.toThrow('requestId must not be empty');
    expect(provider.generate).not.toHaveBeenCalled();
  });

  it.each([
    ['conversationId', 'another-conversation'],
    ['sessionId', 'another-session'],
  ] as const)(
    'rejects context associated with another %s',
    async (field, value) => {
      const provider = createProvider();
      const service = new ConversationService({
        instructions: { content: 'Be concise.', version: 'v2' },
        provider,
      });

      await expect(
        service.process({
          ...request,
          context: {
            conversationId: request.conversationId,
            messages: [],
            sessionId: request.sessionId,
            [field]: value,
          },
        }),
      ).rejects.toThrow(
        'context identifiers must match the conversation request',
      );
      expect(provider.generate).not.toHaveBeenCalled();
    },
  );

  it('keeps only the most recent messages within the provider limit', async () => {
    const provider = createProvider();
    const service = new ConversationService({
      instructions: { content: 'Be concise.', version: 'v2' },
      provider,
    });
    const messages = Array.from({ length: 25 }, (_, index) => ({
      content: `Message ${index}`,
      role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
    }));

    await service.process({
      ...request,
      context: {
        conversationId: request.conversationId,
        messages,
        sessionId: request.sessionId,
      },
    });

    expect(provider.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [
          ...messages.slice(-(MAX_PROVIDER_CONTEXT_MESSAGES - 1)),
          { content: request.message, role: 'user' },
        ],
      }),
    );
  });

  it('limits provider context by total character count', async () => {
    const provider = createProvider();
    const service = new ConversationService({
      instructions: { content: 'Be concise.', version: 'v2' },
      provider,
    });
    const content = 'x'.repeat(MAX_PROVIDER_CONTEXT_CHARACTERS / 3);
    const messages = Array.from({ length: 4 }, (_, index) => ({
      content: `${content.slice(1)}${index}`,
      role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
    }));

    await service.process({
      ...request,
      context: {
        conversationId: request.conversationId,
        messages,
        sessionId: request.sessionId,
      },
    });

    expect(provider.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [
          ...messages.slice(-2),
          { content: request.message, role: 'user' },
        ],
      }),
    );
  });

  it('validates stored session ownership even when client context is present', async () => {
    const provider = createProvider();
    const repository: ConversationRepository = {
      findById: vi.fn().mockResolvedValue({
        ...createStoredConversation(),
        sessionId: 'another-session',
      }),
      save: vi.fn(),
    };
    const service = new ConversationService({
      instructions: { content: 'Be concise.', version: 'v2' },
      provider,
      repository,
    });

    await expect(
      service.process({
        ...request,
        context: {
          conversationId: request.conversationId,
          messages: [],
          sessionId: request.sessionId,
        },
      }),
    ).rejects.toThrow('The stored conversation belongs to another session');
    expect(provider.generate).not.toHaveBeenCalled();
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('preserves full stored history while limiting provider context', async () => {
    const provider = createProvider();
    const storedConversation = createStoredConversation();
    const storedMessages = Array.from({ length: 25 }, (_, index) => ({
      content: `Stored message ${index}`,
      role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
    }));
    const repository: ConversationRepository = {
      findById: vi.fn().mockResolvedValue({
        ...storedConversation,
        messages: storedMessages,
      }),
      save: vi.fn().mockResolvedValue(undefined),
    };
    const service = new ConversationService({
      instructions: { content: 'Be concise.', version: 'v2' },
      provider,
      repository,
    });

    await service.process({
      ...request,
      context: {
        conversationId: request.conversationId,
        messages: storedMessages.slice(-2),
        sessionId: request.sessionId,
      },
    });

    expect(provider.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [
          ...storedMessages.slice(-(MAX_PROVIDER_CONTEXT_MESSAGES - 1)),
          { content: request.message, role: 'user' },
        ],
      }),
    );
    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [
          ...storedMessages,
          { content: request.message, role: 'user' },
          { content: generation.content, role: 'assistant' },
        ],
      }),
    );
  });

  it('rejects inconsistent token usage returned by a provider', async () => {
    const invalidGeneration: AIGenerationResponse = {
      ...generation,
      tokenUsage: { input: 2, output: 3, total: 4 },
    };
    const provider: AIProvider = {
      generate: vi.fn().mockResolvedValue(invalidGeneration),
    };

    const service = new ConversationService({
      instructions: { content: 'Be concise.', version: 'v2' },
      provider,
    });

    await expect(service.process(request)).rejects.toThrow(
      'token usage must contain consistent non-negative integers',
    );
  });
});

function createStoredConversation(): Conversation {
  return {
    conversationId: request.conversationId,
    lastRequestId: 'request-0',
    messages: [{ content: 'What is a force?', role: 'user' }],
    metadata: {
      instructionVersion: 'v1',
      provider: generation.provider,
      tokenUsage: generation.tokenUsage,
    },
    sessionId: request.sessionId,
  };
}
