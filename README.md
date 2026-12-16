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
| Backend    | `ALLOWED_ORIGIN`               | Origen autorizado por CORS                   |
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

Los contratos pueden ampliarse a medida que se incorporen persistencia y otros
servicios, manteniendo actualizados los archivos de ejemplo.
