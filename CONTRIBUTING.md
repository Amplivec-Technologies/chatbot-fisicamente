# Contribuir

## Flujo de trabajo

1. Crear una rama corta desde la rama principal.
2. Mantener cada cambio enfocado en una incidencia.
3. No incorporar credenciales, archivos `.env` ni `.dev.vars`.
4. Agregar o actualizar pruebas cuando cambie el comportamiento.
5. Ejecutar `npm run check` antes de solicitar revision.

## Convenciones

- Usar nombres descriptivos en ingles para codigo, archivos y variables.
- Mantener las responsabilidades del frontend y backend en sus workspaces.
- Compartir codigo solo cuando exista un uso concreto en mas de un workspace.
- Configurar secretos mediante el entorno y documentar cada variable nueva en su
  archivo de ejemplo.
- Utilizar mensajes de commit breves, en presente simple y con un cambio
  coherente por commit.
- Escribir los mensajes de commit en español con el formato
  `<tipo>: <descripcion> [FIS-<numero>]`.

## Pull requests

La descripcion debe indicar el problema resuelto, la estrategia utilizada y la
forma de verificar el cambio. Tambien debe mencionar decisiones pendientes o
riesgos conocidos.

Lista de comprobacion:

- El cambio cumple el alcance de la incidencia.
- No se incluyen secretos ni datos sensibles.
- La documentacion y los ejemplos de entorno estan actualizados.
- Los controles automaticos pasan localmente.
- El cambio no mezcla modificaciones ajenas a la incidencia.
