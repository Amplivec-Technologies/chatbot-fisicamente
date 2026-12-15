# Backend

API serverless del chatbot implementada como una Cloudflare Worker.

## Endpoint

`POST /` recibe cualquier contenido JSON valido y devuelve una respuesta fija:

```text
Hola Pepito
```

Ejemplo:

```sh
curl http://localhost:8787 \
  --header "Content-Type: application/json" \
  --data '{"message":"Hola"}'
```

## Configuracion local

Wrangler carga secretos locales desde `.dev.vars`:

```sh
cp .dev.vars.example .dev.vars
```

`.dev.vars` esta excluido de Git. En entornos desplegados, los valores sensibles
deben configurarse como secretos de Cloudflare y no como variables versionadas.

`ALLOWED_ORIGIN` controla el origen autorizado por CORS. La configuracion
desplegada permite cualquier origen durante esta etapa inicial; debe restringirse
al dominio del frontend antes de publicar la interfaz.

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

Despues de autenticar Wrangler con una cuenta de Cloudflare:

```sh
npm run deploy --workspace @fisicamente/backend
```

Wrangler publica `chatbot-fisicamente-api` en HTTPS mediante el subdominio
`workers.dev` configurado en la cuenta.
