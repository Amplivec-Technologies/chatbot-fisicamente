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

## Verificacion

```sh
npm run check --workspace @fisicamente/backend
```

## Despliegue

Despues de autenticar Wrangler con una cuenta de Cloudflare y verificar el valor
remoto de `ALLOWED_ORIGIN`:

```sh
npm run deploy --workspace @fisicamente/backend
```

Wrangler publica `chatbot-fisicamente-api` en HTTPS mediante el subdominio
`workers.dev` configurado en la cuenta.
