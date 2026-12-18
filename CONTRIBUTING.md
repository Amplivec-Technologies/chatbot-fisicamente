# Contribuir

- Creá una rama desde `develop` y limitá el cambio al alcance de una incidencia de Jira.
- Seguí los [estándares de Amplivec Technologies](https://github.com/Amplivec-Technologies/amplivec-skills/tree/main/skills) para código, arquitectura, Git y Jira.
- Usá mensajes de commit en español con el formato `<tipo>: <descripción> [FIS-<número>]`.
- Mantené las credenciales y la configuración local fuera de Git. Documentá las variables nuevas en las plantillas [`.env.example`](apps/frontend/.env.example) y [`.dev.vars.example`](apps/backend/.dev.vars.example), sin valores reales.
- Actualizá las pruebas y la documentación cuando corresponda. Ejecutá `npm run check` antes de solicitar revisión.
- En el pull request, vinculá la incidencia y resumí el problema, el cambio, las pruebas manuales hechas y los riesgos conocidos.
