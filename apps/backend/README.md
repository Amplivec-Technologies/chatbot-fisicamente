# Backend

API serverless del chatbot implementada como una Cloudflare Worker.

## Endpoint

`POST /` recibe una solicitud de conversacion JSON y devuelve la respuesta del
proveedor configurado.

`GET /health` comprueba que el Worker puede consultar D1. No habilita CORS, no
consume rate limits ni invoca proveedores y esta destinado al monitoreo externo.

Ejemplo:

```sh
curl http://localhost:8787 \
  --header "Content-Type: application/json" \
  --header "Origin: http://localhost:5173" \
  --data '{"conversationId":"conversation-1","message":"Hola","requestId":"request-1","sessionId":"session-1"}'
```

## Configuracion local

Wrangler carga secretos locales desde `.dev.vars`:

```sh
cp .dev.vars.example .dev.vars
```

`.dev.vars` esta excluido de Git. En entornos desplegados, los valores sensibles
deben configurarse como secretos de Cloudflare y no como variables versionadas.

`ALLOWED_ORIGIN` es obligatorio, acepta una lista de origenes separada por comas
y rechaza el comodin `*`. En despliegues debe configurarse con los dominios
reales del frontend; si falta, el Worker rechaza solicitudes de forma segura.
Antes de desplegar, se debe reemplazar cualquier valor remoto anterior,
especialmente `*`, desde **Workers & Pages > Settings > Variables and Secrets**.
`keep_vars` conserva ese valor remoto durante despliegues posteriores.

Las credenciales se cargan mediante secretos de Cloudflare. El binding
`REQUEST_RATE_LIMITER` limita el trafico por visitante y el Durable Object
`PROVIDER_USAGE_LIMITER` aplica un limite global estricto por proveedor. El
cuerpo HTTP, el mensaje, el contexto y los tokens de salida tambien tienen
limites defensivos.

## Desarrollo

Desde la raiz del repositorio:

```sh
npm run dev --workspace @fisicamente/backend
```

La API queda disponible en `http://localhost:8787`.

## Configuración de FísicaMente

`src/configuration/fisicamente.ts` aplica el nombre oficial al prompt
`fisicamente-kip-es-v2.md` para generar la revisión 2.1. Luego incorpora
la referencia de base `knowledge-in-pieces.md` y la síntesis con siete fuentes
`kip-clinical-interventions-es-v1.md`, en ese orden. Las instrucciones principales
tienen precedencia y las referencias amplían el marco interno del tutor.
La API registra la versión compuesta
`fisicamente-kip-es-v2.1+knowledge-in-pieces-es-v1+kip-clinical-interventions-es-v1`.
La composición V1 queda disponible como `FISICAMENTE_INSTRUCTIONS_V1`.
Las pruebas fijan las huellas de la V1 y de la composición activa para detectar
cambios que requieran un nuevo identificador de versión.

El contexto en español es independiente del proveedor. `ConversationService` lo
entrega mediante el contrato `SystemInstructions`: Groq lo transforma en un
mensaje `system` y OpenAI en un mensaje `developer`. La configuracion de produccion
usa Groq y `openai/gpt-oss-120b`. Las pruebas automatizadas validan la composición,
la integridad y la construcción del payload con ese proveedor y con OpenAI; no
sustituyen una prueba en vivo con credenciales y cuota reales.

La [rúbrica V2](src/configuration/evaluations/fisicamente-pedagogical-evaluation-es-v2.md)
conserva los tres casos originales e incorpora seis nuevos. La prueba de integridad
se ejecuta sin llamar al proveedor. Para obtener respuestas reales comparables
de ambas versiones, exportá la clave del proveedor y ejecutá, por ejemplo:

```sh
AI_PROVIDER=groq GROQ_MODEL=openai/gpt-oss-120b GROQ_TEMPERATURE=0.2 \
  GROQ_MAX_COMPLETION_TOKENS=1024 npm run evaluate:pedagogy --workspace @fisicamente/backend
```

El comando realiza tres ejecuciones por caso y versión por defecto (54 solicitudes);
podés cambiar la cantidad con `PEDAGOGICAL_EVALUATION_RUNS`. Para OpenAI usá
`AI_PROVIDER=openai` y las variables `OPENAI_*` equivalentes. El resultado registra
respuestas y tokens; la comparación pedagógica requiere aplicar manualmente los
indicadores de la rúbrica.

Entre los recursos del GPT original que aún no están integrados figuran:

- `Kip-AFriendlyIntroductionreprint.pdf`.
- `[Preprint]Conceptual learning of 2D motion with Portal.pdf`.
- `Toward an epistemology of physics disessa.pdf`.

Las herramientas originales tampoco se anuncian como disponibles: búsqueda web,
generación de imágenes e intérprete de código requieren contratos de herramientas,
ejecución segura y adaptadores específicos por proveedor. La API actual solo
implementa conversación textual; estas capacidades necesitan desarrollos
adicionales.

### Evolución hacia Agent Skills

Los recursos actuales ya separan contenido, identificador y versión mediante un
manifiesto estático. Una migración futura puede trasladar cada unidad a una skill
autocontenida con su metadata y referencias, manteniendo el compositor y la regla
de precedencia como contrato de integración. Esa migración debe ser explícita y
probada; no se implementan descubrimiento dinámico, carga remota, RAG, embeddings
ni llamadas adicionales al modelo en la configuración actual.

## Persistencia

Cloudflare D1 fue seleccionado porque proporciona SQLite administrado, soporte
local en Wrangler, migraciones versionadas y transacciones por lote compatibles
con las restricciones relacionales requeridas por el sistema. El binding `DB`
apunta a la base `chatbot-fisicamente`.

La migracion inicial crea sesiones, conversaciones, solicitudes y mensajes. Los
identificadores de sesion deben ser valores opacos y seudonimos generados por el
cliente; no deben contener correos, nombres ni otros datos directos. La capa no
almacena direcciones IP ni credenciales. Las politicas futuras de privacidad y
conservacion pueden agregar migraciones sin acoplarlas al proveedor de
inteligencia artificial.

Para crear o actualizar la base local de desarrollo:

```sh
npm run db:migrate:local --workspace @fisicamente/backend
```

Para aplicar migraciones en Cloudflare:

```sh
npm run db:migrate:remote --workspace @fisicamente/backend
```

`D1ConversationRepository` implementa el contrato `ConversationRepository`. Sus
escrituras son atomicas e idempotentes por `requestId`, conversacion, sesion y
mensaje. Un reintento completado devuelve la respuesta registrada sin volver a
invocar al proveedor; una solicitud fallida reintentable puede reabrirse con el
mismo identificador. Las solicitudes en proceso o incompatibles devuelven un
conflicto.

Cada solicitud registra el mensaje del usuario antes de invocar servicios
externos y luego queda marcada como completada o fallida. Las respuestas,
timestamps, proveedor, modelo, tokens y version de instrucciones se conservan en
D1. De los recursos de conocimiento solo se almacenan identificadores, orden y
metadatos de version; su contenido no se duplica. Los errores se reducen a codigo,
origen y condicion de reintento para evitar persistir causas o credenciales.

## Acceso historico interno

Los registros historicos solo se exponen mediante endpoints internos `GET`:

- `GET /internal/conversations` devuelve resumenes paginados.
- `GET /internal/conversations/{conversationId}` reconstruye una conversacion
  completa con mensajes, solicitudes, metadata y recursos en orden cronologico.
- `GET /internal/export` descarga conversaciones completas en JSON o NDJSON.

Estos endpoints no habilitan CORS y requieren `Authorization: Bearer <token>`.
Tambien aplican el rate limit por visitante y fallan de forma cerrada si falta
alguno de los secretos. Configurar valores aleatorios independientes de al menos
32 caracteres, nunca variables versionadas:

```sh
openssl rand -base64 48
npx wrangler secret put INTERNAL_API_TOKEN --config apps/backend/wrangler.jsonc
npx wrangler secret put EXPORT_PSEUDONYM_KEY --config apps/backend/wrangler.jsonc
```

`INTERNAL_API_TOKEN` autoriza las consultas. `EXPORT_PSEUDONYM_KEY` genera
seudonimos HMAC estables y cifra los cursores opacos; no debe reutilizarse como
token. Rotar el token revoca inmediatamente el valor anterior. Rotar la clave de
seudonimos impide vincular exportaciones nuevas con seudonimos anteriores, por lo
que debe hacerse como cambio controlado y descartar cursores emitidos previamente.

Las consultas de lista y exportacion aceptan estos parametros opcionales:

- `from` y `to`: fechas ISO 8601; el limite inicial es inclusivo y el final
  exclusivo, aplicados al timestamp de la solicitud.
- `session`: identificador seudonimo exacto de sesion.
- `provider`, `model` e `instructionVersion`: metadata exacta de solicitud.
- `limit`: entre 1 y 100 para resumenes, o entre 1 y 10 para exportaciones.
- `cursor`: valor opaco devuelto en `nextCursor`; no debe modificarse.
- `format`: solo para exportacion, `json` (predeterminado) o `ndjson`.

Cada cursor conserva un instante de corte y pagina por la fecha inmutable de
creacion, de modo que nuevas conversaciones o actualizaciones concurrentes no
omitan elementos del conjunto iniciado. Para proteger la memoria del Worker, una
conversacion individual no puede superar 1.000 mensajes, 500 solicitudes o 1.000
recursos por lectura, ni 8 MB de contenido persistido; una pagina de exportacion
tampoco puede superar en conjunto 1.000 mensajes, 500 solicitudes, 1.000 recursos
u 8 MB. Se debe reducir el filtro o procesar paginas mas pequenas ante
`archive_limit_exceeded`.

Ejemplo de consulta autorizada:

```sh
curl "https://chatbot-fisicamente-api.example/internal/conversations?provider=groq&limit=20" \
  --header "Authorization: Bearer $INTERNAL_API_TOKEN"
```

Ejemplo de exportacion paginada:

```sh
curl "https://chatbot-fisicamente-api.example/internal/export?format=ndjson&from=2026-12-01T00:00:00Z&limit=10" \
  --header "Authorization: Bearer $INTERNAL_API_TOKEN" \
  --output conversations.ndjson
```

La exportacion sustituye los identificadores de sesion, conversacion, solicitud y
recurso por seudonimos. El contenido de mensajes se conserva para investigacion y
puede contener datos introducidos por usuarios; el archivo debe mantenerse cifrado,
compartirse solo con personal autorizado y eliminarse segun la politica aplicable.
No se deben registrar tokens, cursores ni cuerpos exportados en logs o tickets.

## Errores y reintentos

Las respuestas fallidas usan un contrato estable:

```json
{
  "error": {
    "code": "provider_unavailable",
    "message": "The provider is temporarily unavailable",
    "retryable": true
  }
}
```

El backend distingue validacion, autenticacion, disponibilidad, timeout, cuota,
persistencia y conflictos idempotentes. Nunca incluye causas, credenciales ni
mensajes internos. Las llamadas al proveedor vencen a los 90 segundos.

No se realizan reintentos automaticos. Una solicitud fallida marcada como
reintentable puede reabrirse con el mismo `requestId`; una solicitud completada
devuelve la respuesta persistida sin invocar nuevamente al proveedor. Los errores
no reintentables requieren una solicitud nueva.

Los errores de proveedor generan un evento estructurado `ai_provider_error` en
Cloudflare Observability con `provider`, `code`, `status`, `message` y `cause`.
Los errores HTTP conservan solamente `code` y `type` externos; los mensajes se
normalizan para no registrar credenciales ni contenido de conversaciones. Las
causas técnicas del runtime se limitan a nombre y mensaje sanitizado.

## Verificacion

```sh
npm run check --workspace @fisicamente/backend
```

## Despliegue

Despues de autenticar Wrangler, aplicar las migraciones pendientes y verificar
el valor remoto de `ALLOWED_ORIGIN`:

```sh
npm run deploy --workspace @fisicamente/backend
```

Wrangler publica `chatbot-fisicamente-api` en HTTPS mediante el subdominio
`workers.dev` configurado en la cuenta.
