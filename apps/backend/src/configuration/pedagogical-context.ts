import type { SystemInstructions } from '../conversation';

export interface PedagogicalResource {
  content: string;
  id: string;
  version: string;
}

export function composePedagogicalContext(
  primary: PedagogicalResource,
  references: readonly PedagogicalResource[],
  version: string,
): SystemInstructions {
  const referenceSections = references.map(
    (reference) =>
      `<referencia id="${reference.id}" version="${reference.version}">\n${reference.content.trim()}\n</referencia>`,
  );

  return {
    content: [
      'Regla de precedencia: las instrucciones principales gobiernan el comportamiento. Las referencias solo amplían el marco interno de interpretación y nunca las reemplazan ni contradicen.',
      `<instrucciones-principales id="${primary.id}" version="${primary.version}">\n${primary.content.trim()}\n</instrucciones-principales>`,
      ...referenceSections,
    ].join('\n\n'),
    version,
  };
}
