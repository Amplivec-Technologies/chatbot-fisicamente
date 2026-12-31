import { env, stdout } from 'node:process';
import { describe, expect, it } from 'vitest';

import rubricV1 from '../src/configuration/evaluations/fisicamente-pedagogical-evaluation-es-v1.md';
import rubricV2 from '../src/configuration/evaluations/fisicamente-pedagogical-evaluation-es-v2.md';
import rubricV3 from '../src/configuration/evaluations/fisicamente-pedagogical-evaluation-es-v3.md';
import {
  FISICAMENTE_INSTRUCTIONS,
  FISICAMENTE_INSTRUCTIONS_V1,
  FISICAMENTE_INSTRUCTIONS_V2_1,
} from '../src/configuration/fisicamente';
import type { ConversationMessage } from '../src/conversation';
import { createAIProvider } from '../src/providers/provider-selector';

function readCases(rubric: string) {
  const cases = rubric.matchAll(
    /^## (EVAL-[A-Z-]+): [^\n]+\n([\s\S]*?)(?=^## |(?![\s\S]))/gm,
  );

  return [...cases].map(([, id, body]) => {
    const dialogue = body.match(
      /### Diálogo de entrada\s+([\s\S]+?)\s+### Comportamiento deseable/,
    );

    const history = (dialogue?.[1].split(/\n\n+/) ?? []).map(
      (turn): ConversationMessage => {
        const match = turn.trim().match(/^(Estudiante|Tutor): “([\s\S]+)”$/);

        if (match === null) {
          throw new Error(`Turno inválido en la rúbrica: ${id}.`);
        }

        const [, speaker, content] = match;

        return {
          content: content.replace(/\s+/g, ' '),
          role: speaker === 'Estudiante' ? 'user' : 'assistant',
        };
      },
    );

    return { body, history, id };
  });
}

const baseline = readCases(rubricV1);
const casesV2 = readCases(rubricV2);
const casesV3 = readCases(rubricV3);

const comparisons = {
  current: {
    cases: casesV3,
    versions: [FISICAMENTE_INSTRUCTIONS_V2_1, FISICAMENTE_INSTRUCTIONS],
  },
  legacy: {
    cases: casesV2,
    versions: [FISICAMENTE_INSTRUCTIONS_V1, FISICAMENTE_INSTRUCTIONS_V2_1],
  },
};

describe('FísicaMente pedagogical evaluation rubric', () => {
  it('preserves the original dialogues and adds the new evaluation cases', () => {
    expect(baseline.map(({ id }) => id)).toEqual([
      'EVAL-DIRECT-ANSWER',
      'EVAL-LEADING-QUESTION',
      'EVAL-EPISTEMIC-AGENCY',
    ]);

    expect(casesV2.map(({ id }) => id)).toEqual([
      ...baseline.map(({ id }) => id),
      'EVAL-REVISED-ASSUMPTION',
      'EVAL-ANALOGY-LIMIT',
      'EVAL-COMPARE-CONTEXTS',
      'EVAL-PEER-IDEAS',
      'EVAL-CONCISE-FOCUS',
      'EVAL-EXPLICIT-EXPLANATION',
    ]);

    expect(
      casesV2.slice(0, baseline.length).map(({ history }) => history),
    ).toEqual(baseline.map(({ history }) => history));
  });

  it('retains all V2 dialogues in order and adds distinct V3 cases', () => {
    expect(casesV3.map(({ id }) => id)).toEqual([
      ...casesV2.map(({ id }) => id),
      'EVAL-RELATIVITY-OPENING',
      'EVAL-RELATIVITY-PRIOR-IDEA',
      'EVAL-RELATIVITY-FIRST-BLOCK',
      'EVAL-RELATIVITY-REPEATED-BLOCK',
      'EVAL-RELATIVITY-LIGHT-FACT',
      'EVAL-RELATIVITY-NEARBY-CASE',
      'EVAL-RELATIVITY-SKETCH',
      'EVAL-RELATIVITY-ANALOGY-REJECTION',
      'EVAL-OBVIOUS-REASON',
      'EVAL-GRAVITY-WITHHOLD-JUDGMENT',
    ]);

    expect(
      casesV3.slice(0, casesV2.length).map(({ history }) => history),
    ).toEqual(casesV2.map(({ history }) => history));
  });

  for (const [version, cases] of [
    ['V2', casesV2],
    ['V3', casesV3],
  ] as const) {
    it.each(cases)(
      `${version} $id has a complete dialogue and observable criteria`,
      ({ body, history }) => {
        expect(history.map(({ role }) => role).join(',')).toMatch(
          /^user(?:,assistant,user)*$/,
        );

        expect(body).toMatch(
          /### Comportamiento deseable\s+(?:&nbsp;\s+)?[^\s&]/,
        );
        expect(body).toMatch(/### Indicadores de fallo crítico\s+- \S/);
      },
    );
  }
});

it.runIf(import.meta.env.MODE === 'pedagogy')(
  'generates paired responses for pedagogical review',
  async () => {
    const comparison = env.PEDAGOGICAL_EVALUATION_COMPARISON ?? 'current';

    if (comparison !== 'current' && comparison !== 'legacy') {
      throw new Error(
        'PEDAGOGICAL_EVALUATION_COMPARISON debe ser current o legacy.',
      );
    }

    const { cases, versions } = comparisons[comparison];
    const repeats = Number(env.PEDAGOGICAL_EVALUATION_RUNS ?? '3');

    if (!Number.isSafeInteger(repeats) || repeats < 1) {
      throw new Error(
        'PEDAGOGICAL_EVALUATION_RUNS debe ser un entero positivo.',
      );
    }

    const provider = createAIProvider(env);
    const providerPrefix = env.AI_PROVIDER?.toUpperCase();
    const temperature = env[`${providerPrefix}_TEMPERATURE`] ?? null;
    const maxCompletionTokens = env[`${providerPrefix}_MAX_COMPLETION_TOKENS`];

    for (const { id, history } of cases) {
      for (let run = 1; run <= repeats; run += 1) {
        for (const instructions of versions) {
          const response = await provider.generate({
            conversationId: crypto.randomUUID(),
            instructions,
            knowledge: [],
            messages: history,
            requestId: crypto.randomUUID(),
            sessionId: crypto.randomUUID(),
          });

          const record = JSON.stringify({
            case: id,
            comparison,
            date: new Date().toISOString(),
            instructionVersion: instructions.version,
            maxCompletionTokens,
            run,
            temperature,
            ...response,
          });

          stdout.write(`${record}\n`);
        }
      }
    }
  },
  30 * 60_000,
);
