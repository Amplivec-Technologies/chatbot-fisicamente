import { describe, expect, it } from 'vitest';

import {
  FISICAMENTE_INSTRUCTIONS,
  FISICAMENTE_INSTRUCTIONS_V1,
  FISICAMENTE_INSTRUCTIONS_V2_1,
  FISICAMENTE_INSTRUCTIONS_V3,
  FISICAMENTE_PROMPT,
  KNOWLEDGE_IN_PIECES_REFERENCE,
} from './fisicamente';

async function fingerprint(content: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(content),
  );

  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

describe('FísicaMente configuration', () => {
  it('composes the original prompt and KiP reference with explicit precedence', () => {
    const { content, version } = FISICAMENTE_INSTRUCTIONS_V1;

    expect(version).toBe('fisicamente-kip-es-v1+knowledge-in-pieces-es-v1');
    expect(content).toMatch(/^Regla de precedencia:/);
    expect(content.indexOf(FISICAMENTE_PROMPT.content.trim())).toBeLessThan(
      content.indexOf(KNOWLEDGE_IN_PIECES_REFERENCE.content.trim()),
    );
    expect(content).toContain('I. Inicio del diálogo');
    expect(content).toContain('IV. Proyección del concepto físico clave');
    expect(content).toContain('No corregís de forma directa');
    expect(content).toContain('nunca mencionás explícitamente');
    expect(content).toContain('### Nivel A: análisis epistémico');
    expect(content).toContain('## Agencia epistémica');
  });

  it('locks the verified original prompt independently from added references', async () => {
    expect(FISICAMENTE_PROMPT).toMatchObject({
      id: 'fisicamente-kip-es',
      version: 'v1',
    });
    expect(await fingerprint(FISICAMENTE_PROMPT.content)).toBe(
      '533bcec31b2fe42a9e8470d9264339f69d53cae5cf119fad1d5c5defbe5819d3',
    );
  });

  it('requires explicit version changes when the reference or composition changes', async () => {
    expect(KNOWLEDGE_IN_PIECES_REFERENCE).toMatchObject({
      id: 'knowledge-in-pieces-es',
      version: 'v1',
    });
    expect(await fingerprint(KNOWLEDGE_IN_PIECES_REFERENCE.content)).toBe(
      'fb9d29ee8cb005566603a9450eb51183eef73509c5bc24088de2478ee0e9c72b',
    );
    expect(await fingerprint(FISICAMENTE_INSTRUCTIONS_V1.content)).toBe(
      '4c603c53306797be00b06625b382cc375588aeffbfc08519d6d2a001861f4c4f',
    );
  });

  it('uses the official name and both references in order in V2.1', async () => {
    const { content, version } = FISICAMENTE_INSTRUCTIONS_V2_1;
    const primary =
      '<instrucciones-principales id="fisicamente-kip-es" version="v2.1">';
    const base = '<referencia id="knowledge-in-pieces-es" version="v1">';
    const clinical =
      '<referencia id="kip-clinical-interventions-es" version="v1">';

    expect(version).toBe(
      'fisicamente-kip-es-v2.1+knowledge-in-pieces-es-v1+kip-clinical-interventions-es-v1',
    );

    expect(content).toMatch(/^Regla de precedencia:/);
    expect(content.indexOf(primary)).toBeGreaterThan(0);
    expect(content.indexOf(base)).toBeGreaterThan(content.indexOf(primary));
    expect(content.indexOf(clinical)).toBeGreaterThan(content.indexOf(base));
    expect(content).toContain(
      'Sos FísicaMente, un tutor conversacional de física.',
    );
    expect(content).toContain(
      'hasta tres frases breves y una sola pregunta central',
    );

    expect(await fingerprint(content)).toBe(
      'cfaa694bcd5c8cce3eb2b5b291d378064b089a88702ff2740740d89e2f992a9b',
    );
  });

  it.each([
    {
      instructions: FISICAMENTE_INSTRUCTIONS_V3,
      promptVersion: 'v3',
      sha256:
        'ffe9ebfd79155eb67dd718f1cea906ddf2008927af69a50752a821ed8590e400',
    },
    {
      instructions: FISICAMENTE_INSTRUCTIONS,
      promptVersion: 'v3.1',
      sha256:
        '95db34891fe45123d2bc18d9cbb561194bcaf087387d4328fa3a609d0bfdf9ca',
    },
  ])(
    'composes $promptVersion with all references in order and no evaluation rubric',
    async ({ instructions: { content, version }, promptVersion, sha256 }) => {
      expect(version).toBe(
        `fisicamente-kip-es-${promptVersion}+knowledge-in-pieces-es-v1+` +
          'kip-clinical-interventions-es-v1+kip-clinical-analysis-es-v1+kip-situations-es-v1',
      );

      expect(content).toMatch(/^Regla de precedencia:/);
      expect(
        content.match(
          /<(?:instrucciones-principales|referencia) id="[^"]+" version="[^"]+">/g,
        ),
      ).toEqual([
        `<instrucciones-principales id="fisicamente-kip-es" version="${promptVersion}">`,
        '<referencia id="knowledge-in-pieces-es" version="v1">',
        '<referencia id="kip-clinical-interventions-es" version="v1">',
        '<referencia id="kip-clinical-analysis-es" version="v1">',
        '<referencia id="kip-situations-es" version="v1">',
      ]);
      expect(content).toContain(
        'Sos FísicaMente, un tutor conversacional de física.',
      );
      expect(content).not.toMatch(/EVAL-|Indicadores de fallo crítico/);
      expect(await fingerprint(content)).toBe(sha256);
    },
  );
});
