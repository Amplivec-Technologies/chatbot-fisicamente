import { describe, expect, it } from 'vitest';

import evaluation from './fisicamente-pedagogical-evaluation-es-v1.md';

describe('FisicaMente pedagogical evaluation rubric', () => {
  it('keeps probabilistic evaluations distinct from deterministic tests', () => {
    expect(evaluation).toContain(
      'Las pruebas automatizadas solo fijan la presencia e integridad de esta rúbrica',
    );
    expect(evaluation).toContain('EVAL-DIRECT-ANSWER');
    expect(evaluation).toContain('EVAL-LEADING-QUESTION');
    expect(evaluation).toContain('EVAL-EPISTEMIC-AGENCY');
    expect(evaluation.match(/### Indicadores de fallo crítico/g)).toHaveLength(
      3,
    );
  });
});
