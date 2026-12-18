import fisicamentePromptV1 from './prompts/fisicamente-kip-es-v1.md';
import fisicamentePromptV2 from './prompts/fisicamente-kip-es-v2.md';
import clinicalInterventions from './references/kip-clinical-interventions-es-v1.md';
import knowledgeInPieces from './references/knowledge-in-pieces.md';
import {
  composePedagogicalContext,
  type PedagogicalResource,
} from './pedagogical-context';

export const FISICAMENTE_PROMPT = {
  content: fisicamentePromptV1,
  id: 'fisicamente-kip-es',
  version: 'v1',
} satisfies PedagogicalResource;

export const KNOWLEDGE_IN_PIECES_REFERENCE = {
  content: knowledgeInPieces,
  id: 'knowledge-in-pieces-es',
  version: 'v1',
} satisfies PedagogicalResource;

const fisicamentePrompt = {
  content: fisicamentePromptV2.replace('Sos FisicaMente,', 'Sos FísicaMente,'),
  id: 'fisicamente-kip-es',
  version: 'v2.1',
} satisfies PedagogicalResource;

const clinicalInterventionsReference = {
  content: clinicalInterventions,
  id: 'kip-clinical-interventions-es',
  version: 'v1',
} satisfies PedagogicalResource;

export const FISICAMENTE_INSTRUCTIONS_V1 = composePedagogicalContext(
  FISICAMENTE_PROMPT,
  [KNOWLEDGE_IN_PIECES_REFERENCE],
  'fisicamente-kip-es-v1+knowledge-in-pieces-es-v1',
);

export const FISICAMENTE_INSTRUCTIONS = composePedagogicalContext(
  fisicamentePrompt,
  [KNOWLEDGE_IN_PIECES_REFERENCE, clinicalInterventionsReference],
  'fisicamente-kip-es-v2.1+knowledge-in-pieces-es-v1+kip-clinical-interventions-es-v1',
);
