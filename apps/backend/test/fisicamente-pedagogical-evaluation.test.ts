import { env, stdout } from 'node:process';
import { describe, expect, it } from 'vitest';

import rubricV1 from '../src/configuration/evaluations/fisicamente-pedagogical-evaluation-es-v1.md';
import rubricV2 from '../src/configuration/evaluations/fisicamente-pedagogical-evaluation-es-v2.md';
import {
  FISICAMENTE_INSTRUCTIONS,
  FISICAMENTE_INSTRUCTIONS_V1,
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
const cases = readCases(rubricV2);

describe('FisicaMente pedagogical evaluation rubric', () => {
  it('preserves the original dialogues and adds the new evaluation cases', () => {
    expect(baseline.map(({ id }) => id)).toEqual([
      'EVAL-DIRECT-ANSWER',
      'EVAL-LEADING-QUESTION',
      'EVAL-EPISTEMIC-AGENCY',
    ]);

    expect(cases.map(({ id }) => id)).toEqual([
      ...baseline.map(({ id }) => id),
      'EVAL-REVISED-ASSUMPTION',
      'EVAL-ANALOGY-LIMIT',
      'EVAL-COMPARE-CONTEXTS',
      'EVAL-PEER-IDEAS',
      'EVAL-CONCISE-FOCUS',
      'EVAL-EXPLICIT-EXPLANATION',
    ]);

    expect(
      cases.slice(0, baseline.length).map(({ history }) => history),
    ).toEqual(baseline.map(({ history }) => history));
  });

  it.each(cases)(
    '$id has a complete dialogue and observable criteria',
    ({ body, history }) => {
      expect(history.map(({ role }) => role).join(',')).toMatch(
        /^user(?:,assistant,user)*$/,
      );

      expect(body).toMatch(/### Comportamiento deseable\s+\S/);
      expect(body).toMatch(/### Indicadores de fallo crítico\s+- \S/);
    },
  );
});

it.runIf(import.meta.env.MODE === 'pedagogy')(
  'generates paired V1/V2 responses for pedagogical review',
  async () => {
    const provider = createAIProvider({ ...env, AI_PROVIDER: env.AI_PROVIDER });
    const repeats = Number(env.PEDAGOGICAL_EVALUATION_RUNS ?? '3');

    if (!Number.isSafeInteger(repeats) || repeats < 1) {
      throw new Error(
        'PEDAGOGICAL_EVALUATION_RUNS debe ser un entero positivo.',
      );
    }

    const versions = [FISICAMENTE_INSTRUCTIONS_V1, FISICAMENTE_INSTRUCTIONS];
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
