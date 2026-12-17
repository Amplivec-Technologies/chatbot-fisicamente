# Fisicamente Chatbot

Monorepo del chatbot web multiproveedor de Fisicamente. El proyecto separa la
interfaz web de la API serverless para permitir que ambos componentes se
desarrollen, prueben y desplieguen de forma independiente.

## Estructura

```text
.
|-- apps/
|   |-- backend/   # API sobre Cloudflare Workers
|   `-- frontend/  # Aplicacion web del chatbot
|-- .opencode/     # Skills compartidas de Amplivec (submodulo Git)
|-- .editorconfig
|-- .prettierrc.json
`-- package.json   # Configuracion del monorepo
```

## Requisitos

- Node.js 22.14 o una version compatible de Node.js 22
- npm 10.9 o posterior

Si se utiliza `nvm`, la version esperada puede activarse con:

```sh
nvm use
```

## Instalacion

Para una clonacion nueva, inicializar el repositorio junto con las skills:

```sh
git clone --recurse-submodules <url-del-repositorio>
```

Si el repositorio ya fue clonado, inicializar o actualizar el submodulo desde la
raiz:

```sh
git submodule update --init --recursive
```

Luego instalar las dependencias y crear la configuracion local:

```sh
npm install
cp apps/frontend/.env.example apps/frontend/.env.local
cp apps/backend/.dev.vars.example apps/backend/.dev.vars
```

Los archivos creados en el segundo y tercer comando son locales y no deben
incorporarse al repositorio. Los valores incluidos en los ejemplos no son
secretos reales.

## Desarrollo local

Cada aplicación mantiene sus propios comandos y dependencias dentro de su
workspace. Para ejecutar un comando de un workspace:

```sh
npm run <comando> --workspace @fisicamente/frontend
npm run <comando> --workspace @fisicamente/backend
```

## Calidad

```sh
npm run format
npm run format:check
```

Antes de abrir un pull request se debe ejecutar `npm run check`. Las
convenciones de trabajo y la lista de comprobacion estan en
[CONTRIBUTING.md](CONTRIBUTING.md).

Los estandares compartidos de Amplivec estan disponibles para OpenCode en
`.opencode/skills`. El submodulo solo versiona una referencia al repositorio
central; sus archivos no deben copiarse ni modificarse desde este proyecto.

## Variables de entorno

El frontend solo puede contener configuracion publica. Vite expone al navegador
las variables con prefijo `VITE_`, por lo que nunca deben utilizarse para claves
o secretos.

El backend utiliza `.dev.vars` durante el desarrollo local y secretos de
Cloudflare en los entornos desplegados. Las claves de Groq y OpenAI deben
permanecer exclusivamente en el backend.

| Componente | Variable                       | Proposito                                    |
| ---------- | ------------------------------ | -------------------------------------------- |
| Frontend   | `VITE_API_URL`                 | URL base de la API                           |
| Backend    | `ALLOWED_ORIGIN`               | Origenes autorizados por CORS                |
| Backend    | `AI_PROVIDER`                  | Proveedor activo (`groq` u `openai`)         |
| Backend    | `GROQ_API_KEY`                 | Credencial privada de Groq                   |
| Backend    | `GROQ_MODEL`                   | Modelo de Groq                               |
| Backend    | `GROQ_TEMPERATURE`             | Aleatoriedad de Groq entre `0` y `2`         |
| Backend    | `GROQ_MAX_COMPLETION_TOKENS`   | Limite maximo de tokens generados por Groq   |
| Backend    | `OPENAI_API_KEY`               | Credencial privada de OpenAI                 |
| Backend    | `OPENAI_MODEL`                 | Modelo de OpenAI                             |
| Backend    | `OPENAI_TEMPERATURE`           | Aleatoriedad de OpenAI entre `0` y `2`       |
| Backend    | `OPENAI_MAX_COMPLETION_TOKENS` | Limite maximo de tokens generados por OpenAI |

`AI_PROVIDER` es obligatorio y admite exclusivamente `groq` u `openai`.
Wrangler configura inicialmente `groq`; solo se requiere la clave y
configuracion del proveedor seleccionado.

`ALLOWED_ORIGIN` admite una lista separada por comas y no acepta `*`. Debe
configurarse con los origenes reales del frontend antes de desplegar y cualquier
valor remoto anterior, incluido `*`, debe reemplazarse. Wrangler usa `keep_vars`
para conservar esa configuracion remota. Las claves `GROQ_API_KEY` y
`OPENAI_API_KEY` se cargan como secretos de Cloudflare y no se incluyen en
`wrangler.jsonc`.

## Controles operativos

El Worker aplica un limite aproximado de 10 solicitudes por visitante cada 60
segundos mediante Rate Limiting de Cloudflare. En ausencia de cuentas, el
visitante se identifica mediante `CF-Connecting-IP`; las solicitudes sin esa
cabecera comparten un limite conservador.

Un Durable Object aplica adicionalmente un limite global estricto por
credencial: 30 solicitudes por minuto para Groq y 20 para OpenAI. De esta forma,
la rotacion de direcciones no permite superar la politica operativa del
proveedor activo.

Cada solicitud admite hasta 64 KiB y mensajes de hasta 600 caracteres. El
contexto mantiene sus limites propios y los proveedores reciben como maximo
2048 tokens de salida para Groq o 1024 para OpenAI. Las solicitudes que superan
estos limites se rechazan antes de invocar servicios externos.

## Persistencia

El backend utiliza Cloudflare D1 mediante el binding `DB`. La migracion
`apps/backend/migrations/0001_initial.sql` define sesiones seudonimas,
conversaciones, solicitudes y mensajes con claves foraneas, orden cronologico e
indices de consulta. El adaptador `D1ConversationRepository` mantiene la
persistencia separada del servicio de conversacion y previene registros
duplicados o inconsistentes.

El servicio registra el ciclo de cada solicitud, incluyendo mensajes, tiempos,
proveedor, modelo, tokens, version de instrucciones, referencias de conocimiento
y errores sanitizados. Los reintentos completados reutilizan la respuesta
persistida y no generan una segunda llamada al proveedor.

## Configuracion del tutor

Fisic@mente conserva la metodología KiP y el estilo de entrevista clínica del GPT
original mediante recursos Markdown inmutables y exclusivos del backend. La
configuración compone la transcripción versionada del prompt original con una
referencia teórica KiP, siempre después de una regla explícita que da precedencia
al prompt. La versión activa
`fisicamente-kip-es-v1+knowledge-in-pieces-es-v1` se envía con el mismo contenido
a Groq y OpenAI; cada proveedor la ubica en el rol de instrucciones que admite.

Las pruebas deterministas fijan las huellas de ambos recursos, el orden de
composición y los payloads de proveedores. Una rúbrica separada define evaluaciones
probabilísticas sobre respuestas prematuras, preguntas orientadas y agencia
epistémica; esos casos requieren ejecuciones reales y revisión pedagógica.

La interfaz preserva el nombre, la descripción y las tres frases iniciales del
tutor. La base de conocimiento documental, la búsqueda web, la generación de
imágenes y el intérprete de código fueron relevados pero requieren implementaciones
adicionales y no se presentan como capacidades disponibles.

## Gestion de errores

La API devuelve errores normalizados con `code`, `message` y `retryable`. El
proveedor tiene un timeout de 90 segundos y el cliente espera hasta 100 segundos.
No hay reintentos automaticos: la interfaz solo ofrece un retry explicito cuando
es seguro, reutilizando el mismo `requestId` para preservar la idempotencia.

El entorno local se prepara con:

```sh
npm run db:migrate:local --workspace @fisicamente/backend
```

Las migraciones remotas se aplican explicitamente antes del despliegue con
`npm run db:migrate:remote --workspace @fisicamente/backend`.

## Produccion

El despliegue coordinado utiliza Cloudflare Workers, D1 y Pages mediante
`.github/workflows/deploy.yml`. La configuracion inicial, validacion integral,
monitoreo, actualizacion, respaldo y recuperacion estan documentados en el
[runbook de produccion](docs/production-runbook.md). La API expone `GET /health`
para comprobar Worker y D1 sin consumir cuota de los proveedores.
