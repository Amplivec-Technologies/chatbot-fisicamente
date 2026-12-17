import fisicamentePrompt from './prompts/fisicamente-kip-es-v1.md';
import knowledgeInPieces from './references/knowledge-in-pieces.md';
import {
  composePedagogicalContext,
  type PedagogicalResource,
} from './pedagogical-context';

export const FISICAMENTE_PROMPT = {
  content: fisicamentePrompt,
  id: 'fisicamente-kip-es',
  version: 'v1',
} satisfies PedagogicalResource;

export const KNOWLEDGE_IN_PIECES_REFERENCE = {
  content: knowledgeInPieces,
  id: 'knowledge-in-pieces-es',
  version: 'v1',
} satisfies PedagogicalResource;

export const FISICAMENTE_INSTRUCTIONS = composePedagogicalContext(
  FISICAMENTE_PROMPT,
  [KNOWLEDGE_IN_PIECES_REFERENCE],
  'fisicamente-kip-es-v1+knowledge-in-pieces-es-v1',
);
