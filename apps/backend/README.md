# Backend

API serverless del chatbot implementada como una Cloudflare Worker.

## Endpoint

`POST /` recibe una solicitud de conversacion JSON y devuelve la respuesta del
proveedor configurado.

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
