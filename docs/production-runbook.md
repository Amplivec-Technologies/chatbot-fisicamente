# Operacion de produccion

Este runbook define el despliegue y la validacion del MVP en Cloudflare. El
frontend se publica mediante la version actual de Pages sobre Workers Static
Assets como `chatbot-fisicamente` y la API como el Worker
`chatbot-fisicamente-api`; D1 conserva las conversaciones.

## Endpoints de produccion

- Frontend: `https://chatbot-fisicamente.fisicamente.workers.dev`.
- API: `https://chatbot-fisicamente-api.fisicamente.workers.dev`.
- Salud: `https://chatbot-fisicamente-api.fisicamente.workers.dev/health`.

La variable `PRODUCTION_API_URL` debe coincidir con el endpoint de API y
`ALLOWED_ORIGIN` con el endpoint del frontend.

## Alta inicial

1. Crear el Worker de assets `chatbot-fisicamente` mediante
   `npm run deploy:frontend`. No conectar una compilacion automatica del panel;
   GitHub Actions es la unica fuente de despliegues.
2. Confirmar que la base D1 `chatbot-fisicamente` coincide con el `database_id`
   de `apps/backend/wrangler.jsonc`.
3. Crear el environment protegido `production` en GitHub y restringirlo a
   `main`. Agregar los secretos `CLOUDFLARE_ACCOUNT_ID` y
   `CLOUDFLARE_API_TOKEN`. El token debe limitarse a esta cuenta con permisos de
   escritura para Workers, Pages, D1 y Durable Objects. Deben cargarse en
   **Settings > Environments > production > Environment secrets**, no como
   variables ni en otro environment; el workflow los resuelve desde `secrets`.
4. Agregar la variable de repositorio `PRODUCTION_API_URL` con el origen HTTPS
   del Worker, sin barra final, desde **Settings > Secrets and variables >
   Actions > Variables**. Por ejemplo,
   `https://chatbot-fisicamente-api.<subdominio>.workers.dev`.
5. Configurar en el Worker la variable `ALLOWED_ORIGIN` con el origen HTTPS de
   Pages y, si corresponde, el dominio propio. Separar multiples origenes con
   comas y no utilizar `*`.
6. Cargar secretos independientes con `npx wrangler secret put <NOMBRE>
--config apps/backend/wrangler.jsonc`: `GROQ_API_KEY` u `OPENAI_API_KEY`,
   `INTERNAL_API_TOKEN` y `EXPORT_PSEUDONYM_KEY`. Los dos ultimos deben ser
   valores aleatorios distintos de al menos 32 caracteres.
7. Configurar `AI_PROVIDER`, modelo, temperatura y limite de tokens como
   variables del Worker. Nunca guardar credenciales en GitHub Variables,
   `wrangler.jsonc` ni variables `VITE_`.
8. Ejecutar manualmente el workflow **Deploy production**. Este verifica el
   codigo, aplica migraciones, publica la API, comprueba D1 mediante `/health` y
   finalmente publica el frontend.
9. Asociar los dominios propios desde Cloudflare y mantener HTTPS obligatorio.
   Actualizar `ALLOWED_ORIGIN` y `PRODUCTION_API_URL` si cambia algun origen.

## Validacion de una publicacion

No autorizar una publicacion hasta completar esta lista y registrar fecha,
commit, revisor, proveedor y modelo utilizados:

- El workflow finaliza sin errores y `GET <PRODUCTION_API_URL>/health` responde
  `200` con `{"status":"ok"}`.
- El frontend carga por HTTPS en escritorio y movil, sin errores de consola ni
  contenido mixto.
- Una conversacion nueva recibe respuesta, conserva el contexto al continuar y
  presenta correctamente los estados de espera y error.
- La respuesta registra proveedor, modelo, tokens y version de instrucciones en
  D1; la conversacion reaparece mediante `GET /internal/conversations`.
- La exportacion interna JSON o NDJSON funciona con autorizacion y no contiene
  identificadores originales.
- Se ejecutan los casos de
  `apps/backend/src/configuration/evaluations/fisicamente-pedagogical-evaluation-es-v1.md`
  y se aprueba la revision pedagogica correspondiente.
- CORS rechaza un origen ajeno, los endpoints internos rechazan un token
  invalido, Pages entrega las cabeceras de seguridad definidas en
  `apps/frontend/public/_headers` y los limites devuelven `429` sin filtrar datos
  internos.
- Se hace una validacion controlada con Groq y otra con OpenAI: cambiar
  `AI_PROVIDER` y su modelo, desplegar el Worker, ejecutar una conversacion y
  verificar la metadata historica. Restaurar la configuracion aprobada al final.

La prueba con proveedores consume cuota y no forma parte del smoke test
automatico. No usar mensajes reales de estudiantes para estas verificaciones.

## Monitoreo

- Configurar un monitor HTTPS externo sobre `GET /health`. Alertar despues de
  dos respuestas no exitosas consecutivas; el endpoint consulta D1 pero no
  consume limites ni cuota de proveedores.
- Habilitar alertas de errores del Worker, uso de CPU, excepciones, D1 y consumo
  de proveedores. La observabilidad del Worker ya esta habilitada en Wrangler.
- Revisar semanalmente tasas `429`, errores `5xx`, latencia y cuota. Los logs no
  deben incluir cuerpos, tokens, cursores, exportaciones ni credenciales.

## Actualizacion y recuperacion

Cada push aprobado a `main` publica en orden migraciones, API y frontend. Las
migraciones deben ser compatibles con la version anterior porque el codigo no se
publica hasta que finalizan. Los cambios destructivos requieren una migracion
posterior separada, una vez estabilizada la version nueva.

Ante una falla:

1. Detener nuevas publicaciones y determinar si afecta frontend, Worker,
   proveedor o D1.
2. Para frontend o Worker, restaurar desde Cloudflare Deployments la ultima
   version aprobada y repetir `/health` y la lista de validacion.
3. Para un proveedor, restaurar `AI_PROVIDER` y el modelo aprobados sin copiar ni
   rotar innecesariamente las credenciales.
4. Para D1, deshabilitar temporalmente el acceso publico si existe riesgo de
   corrupcion. Restaurar un backup o punto de recuperacion de D1 en una base de
   verificacion antes de reemplazar produccion. Nunca intentar revertir una
   migracion mediante SQL improvisado.
5. Registrar impacto, intervalo, version restaurada y comprobaciones realizadas.

Antes de una migracion de riesgo o cambio de retencion, crear y verificar un
backup de D1 desde Cloudflare. Trimestralmente se debe ensayar la restauracion en
una base aislada y comprobar conteos, lectura historica y exportacion. Las
exportaciones de conversaciones no sustituyen un backup y deben almacenarse
cifradas con acceso restringido y eliminarse segun la politica vigente.

## Mantenimiento

- Renovar tokens de despliegue y acceso interno con privilegio minimo.
- Revisar mensualmente dependencias, modelos disponibles, limites y costos.
- Mantener los recursos pedagogicos versionados; un cambio requiere pruebas de
  integridad y una nueva version de instrucciones.
- Conservar los despliegues y backups necesarios para cumplir la politica de
  recuperacion, sin extender la retencion de conversaciones por defecto.
