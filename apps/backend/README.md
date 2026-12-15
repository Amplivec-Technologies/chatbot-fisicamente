# Backend

API serverless del chatbot. Este workspace alojara la Cloudflare Worker, el
servicio de conversacion y los adaptadores de proveedores y persistencia.

## Configuracion local

Wrangler carga secretos locales desde `.dev.vars`:

```sh
cp .dev.vars.example .dev.vars
```

`.dev.vars` esta excluido de Git. En entornos desplegados, los valores sensibles
deben configurarse como secretos de Cloudflare y no como variables versionadas.
