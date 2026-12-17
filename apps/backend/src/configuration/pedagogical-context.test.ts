import { describe, expect, it } from 'vitest';

import { composePedagogicalContext } from './pedagogical-context';

describe('composePedagogicalContext', () => {
  it('composes resources in a stable, caller-defined order', () => {
    const result = composePedagogicalContext(
      { content: '  Primary content\n', id: 'primary', version: 'v1' },
      [
        { content: 'First reference', id: 'first', version: 'v2' },
        { content: 'Second reference', id: 'second', version: 'v3' },
      ],
      'context-v1',
    );

    expect(result.version).toBe('context-v1');
    expect(result.content).toBe(
      'Regla de precedencia: las instrucciones principales gobiernan el comportamiento. Las referencias solo amplían el marco interno de interpretación y nunca las reemplazan ni contradicen.\n\n' +
        '<instrucciones-principales id="primary" version="v1">\nPrimary content\n</instrucciones-principales>\n\n' +
        '<referencia id="first" version="v2">\nFirst reference\n</referencia>\n\n' +
        '<referencia id="second" version="v3">\nSecond reference\n</referencia>',
    );
  });
});
