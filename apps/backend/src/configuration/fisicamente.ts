import fisicamentePromptV1 from './prompts/fisicamente-kip-es-v1.md';
import fisicamentePromptV2 from './prompts/fisicamente-kip-es-v2.md';
import fisicamentePromptV3 from './prompts/fisicamente-kip-es-v3.md';
import fisicamentePromptV3_1 from './prompts/fisicamente-kip-es-v3.1.md';
import clinicalAnalysis from './references/kip-clinical-analysis-es-v1.md';
import clinicalInterventions from './references/kip-clinical-interventions-es-v1.md';
import situations from './references/kip-situations-es-v1.md';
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

const promptV2_1 = {
  content: fisicamentePromptV2.replace('Sos FisicaMente,', 'Sos FísicaMente,'),
  id: 'fisicamente-kip-es',
  version: 'v2.1',
} satisfies PedagogicalResource;

const promptV3 = {
  content: fisicamentePromptV3,
  id: 'fisicamente-kip-es',
  version: 'v3',
} satisfies PedagogicalResource;

const promptV3_1 = {
  content: fisicamentePromptV3_1,
  id: 'fisicamente-kip-es',
  version: 'v3.1',
} satisfies PedagogicalResource;

const clinicalInterventionsReference = {
  content: clinicalInterventions,
  id: 'kip-clinical-interventions-es',
  version: 'v1',
} satisfies PedagogicalResource;

const clinicalAnalysisReference = {
  content: clinicalAnalysis,
  id: 'kip-clinical-analysis-es',
  version: 'v1',
} satisfies PedagogicalResource;

const situationsReference = {
  content: situations,
  id: 'kip-situations-es',
  version: 'v1',
} satisfies PedagogicalResource;

const referencesV2_1 = [
  KNOWLEDGE_IN_PIECES_REFERENCE,
  clinicalInterventionsReference,
];

const referencesV3 = [
  ...referencesV2_1,
  clinicalAnalysisReference,
  situationsReference,
];

export const FISICAMENTE_INSTRUCTIONS_V1 = composePedagogicalContext(
  FISICAMENTE_PROMPT,
  [KNOWLEDGE_IN_PIECES_REFERENCE],
  'fisicamente-kip-es-v1+knowledge-in-pieces-es-v1',
);

export const FISICAMENTE_INSTRUCTIONS_V2_1 = composePedagogicalContext(
  promptV2_1,
  referencesV2_1,
  'fisicamente-kip-es-v2.1+knowledge-in-pieces-es-v1+kip-clinical-interventions-es-v1',
);

export const FISICAMENTE_INSTRUCTIONS_V3 = composePedagogicalContext(
  promptV3,
  referencesV3,
  [promptV3, ...referencesV3]
    .map(({ id, version }) => `${id}-${version}`)
    .join('+'),
);

export const FISICAMENTE_INSTRUCTIONS = composePedagogicalContext(
  promptV3_1,
  referencesV3,
  [promptV3_1, ...referencesV3]
    .map(({ id, version }) => `${id}-${version}`)
    .join('+'),
);
