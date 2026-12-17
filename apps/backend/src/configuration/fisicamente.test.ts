import { describe, expect, it } from 'vitest';

import { FISICAMENTE_INSTRUCTIONS } from './fisicamente';

describe('Fisic@mente configuration', () => {
  it('keeps the KiP intervention and response constraints versioned', () => {
    const { content, version } = FISICAMENTE_INSTRUCTIONS;

    expect(version).toBe('fisicamente-kip-es-v1');
    expect(content).toContain('I. Inicio del diálogo');
    expect(content).toContain('IV. Proyección del concepto físico clave');
    expect(content).toContain('No evaluás las respuestas');
    expect(content).toContain('No corregís de forma directa');
    expect(content).toContain('nunca de “clases de coordinación”');
  });

  it('requires an explicit version change when the prompt content changes', async () => {
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(FISICAMENTE_INSTRUCTIONS.content),
    );
    const fingerprint = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');

    expect(fingerprint).toBe(
      'c9750962ac16fe3f067c130754525d01ad57e046a2674159fc7c14760122469e',
    );
  });
});
