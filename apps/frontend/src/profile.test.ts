import { describe, expect, it } from 'vitest';

import page from '../index.html?raw';

describe('Fisic@mente profile', () => {
  it('preserves the original name, description, and conversation starters', () => {
    const normalizedPage = page.replace(/\s+/g, ' ');

    expect(normalizedPage).toContain(
      '<h1 id="conversation-title">Fisic@mente</h1>',
    );
    expect(normalizedPage).toContain(
      'Te ayudo a resolver problemas de física como si fueras un científico.',
    );
    expect(normalizedPage).toContain('Hola, ¿me ayudás con un problema?');
    expect(normalizedPage).toContain('Proponeme un problema desafiante.');
    expect(normalizedPage).toContain(
      'Proponeme un problema desafiante de cuántica.',
    );
  });
});
