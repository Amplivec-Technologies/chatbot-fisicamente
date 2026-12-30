# Chatbot FísicaMente

&nbsp;
Chatbot web multiproveedor de inteligencia artificial orientado a la enseñanza y el aprendizaje
de la física, con una arquitectura modular que permite integrar distintos modelos de IA.

## Arquitectura

&nbsp;
El monorepo usa npm workspaces y separa dos aplicaciones:

- [Frontend](apps/frontend): interfaz web en TypeScript con Vite, sin framework de interfaz,
  desplegada en Cloudflare Workers Static Assets.
- [Backend](apps/backend): API en TypeScript sobre Cloudflare Workers.
  Usa Groq, OpenAI o Anthropic para generar respuestas y Cloudflare D1 para guardar
  las conversaciones.

## Variables de entorno

&nbsp;
Consultá las plantillas para configurar el entorno local:

- Frontend: [`apps/frontend/.env.example`](apps/frontend/.env.example) → `.env.local`.
- Backend: [`apps/backend/.dev.vars.example`](apps/backend/.dev.vars.example) → `.dev.vars`.

&nbsp;
Git ignora `.env.local` y `.dev.vars`; solo se versionan las plantillas.

## Instalación y ejecución local

&nbsp;
Requisitos: Node.js 22.14 y npm 10.9 o posteriores.

```sh
git clone --recurse-submodules https://github.com/Amplivec-Technologies/chatbot-fisicamente.git
cd chatbot-fisicamente
npm ci
cp apps/frontend/.env.example apps/frontend/.env.local
cp apps/backend/.dev.vars.example apps/backend/.dev.vars
npm run db:migrate:local --workspace @fisicamente/backend
```

&nbsp;
Si ya clonaste el repositorio, ejecutá `git submodule update --init --recursive` desde la raíz.
En `apps/backend/.dev.vars`, configurá las claves de los proveedores que quieras usar en el chat.
Para el puerto del frontend que se usa abajo, configurá `ALLOWED_ORIGIN=http://localhost:5174`.
En `apps/frontend/.env.local`, usá `VITE_API_URL=http://localhost:8787` para el acceso
desde la computadora.
Las claves van únicamente en el backend.

&nbsp;
Desde la raíz, iniciá cada aplicación en una terminal distinta:

```sh
npm run dev --workspace @fisicamente/backend
npm run dev --workspace @fisicamente/frontend -- --host 0.0.0.0 --port 5174 --strictPort
```

&nbsp;
Desde la computadora, abrí [http://localhost:5174](http://localhost:5174).
Desde el celular, conectate a la misma red Wi‑Fi y abrí la dirección `Network` que imprime Vite,
por ejemplo `http://192.168.0.40:5174`.
La API sigue escuchando en `http://localhost:8787`.
Si el puerto `5174` ya está ocupado, detené la vista previa anterior antes de iniciar Vite.

&nbsp;
El acceso por HTTP desde el celular sirve para comprobar que la página carga.
Para usar el chat desde el celular por Wi‑Fi, el frontend necesita HTTPS con un certificado que
el celular reconozca como confiable y acceso a la API, por ejemplo a través de un proxy del
mismo origen.

&nbsp;
Para contribuir, consultá [CONTRIBUTING.md](CONTRIBUTING.md).

## Deploy

&nbsp;
El workflow [Deploy production](.github/workflows/deploy.yml) se ejecuta al publicar cambios
en `main` o manualmente desde GitHub Actions.
Corre las verificaciones, aplica las migraciones de D1, publica la API, comprueba `GET /health`
y publica el frontend.
También verifica el acceso HTTPS a los dominios personalizados y que la API
permita el origen del frontend mediante CORS.
No configures un despliegue automático paralelo desde el panel de Cloudflare.

- **Dominios:** el frontend usa `https://fisicamente.amplivec.com` y la API
  `https://fisicamente-api.amplivec.com`.
  Las URLs `workers.dev` siguen habilitadas durante la transición.
- **GitHub:** creá el entorno protegido `production`, restringido a `main`, con los secretos
  `CLOUDFLARE_ACCOUNT_ID` y `CLOUDFLARE_API_TOKEN`.
  Limitá el token a la cuenta de producción y a los permisos de despliegue necesarios.
  Cuando el primer despliegue con dominios personalizados pase las verificaciones,
  actualizá la variable de repositorio `PRODUCTION_API_URL` a
  `https://fisicamente-api.amplivec.com` y volvé a ejecutar el workflow.
- **Cloudflare:** verificá que el `database_id` de
  [`apps/backend/wrangler.jsonc`](apps/backend/wrangler.jsonc) corresponda a la base D1
  de producción.
  Antes de publicar los cambios con las rutas de Wrangler, `amplivec.com` debe estar
  activo como zona DNS en la misma cuenta que los Workers.
  Para conservar el plan gratuito, preservá los registros existentes al migrar la zona
  y cambiá los servidores DNS en el registrador.
  Al vincular los dominios, Cloudflare crea sus registros y emite los certificados HTTPS.
  `ALLOWED_ORIGIN` permite el nuevo origen del frontend y el anterior.
  Para habilitar los tres proveedores, verificá sus modelos y parámetros de generación
  y los secretos del Worker: `GROQ_API_KEY`, `OPENAI_API_KEY` y `ANTHROPIC_API_KEY`.
  Para el acceso interno, cargá `INTERNAL_API_TOKEN` y `EXPORT_PSEUDONYM_KEY`
  como secretos del Worker, con valores aleatorios distintos de al menos 32 caracteres.
- **Validación:**
  comprobá que `GET /health` responda `200` en el nuevo dominio de la API.
  Desde `https://fisicamente.amplivec.com`, probá una conversación de varios turnos
  con datos ficticios y verificá que se haya guardado en D1.
- **Recuperación:** mantené las migraciones compatibles con la versión anterior
  y verificá un respaldo de D1 antes de una migración de riesgo.
  Si falla una publicación, restaurá la última versión aprobada del componente
  afectado desde Cloudflare Deployments.
  Si el problema afecta a D1, verificá el respaldo o punto de recuperación en una
  base aislada antes de reemplazar producción.

## Persistencia en D1

&nbsp;
Para listar las tablas persistidas, ejecutá esta consulta en la base de datos D1:

```sql
SELECT name
FROM sqlite_master
WHERE type = 'table'
ORDER BY name;
```

## Comportamiento del chatbot

&nbsp;
Estas carpetas son la fuente de verdad para configurar y evaluar el comportamiento
pedagógico de FísicaMente:

- [`prompts`](apps/backend/src/configuration/prompts):
  contiene las instrucciones principales del tutor.
  Define su rol, su tono y cómo guía al estudiante durante la conversación.
- [`references`](apps/backend/src/configuration/references):
  aporta el marco pedagógico y ejemplos de intervención que orientan cómo el tutor interpreta
  el razonamiento del estudiante y elige la siguiente pregunta.
  Complementa las instrucciones principales.
- [`evaluations`](apps/backend/src/configuration/evaluations):
  contiene casos de conversación y rúbricas para verificar si las respuestas cumplen
  los objetivos pedagógicos.
  Se usa en las evaluaciones y no se envía al modelo durante el chat.

## Licencia

&nbsp;
Copyright © 2026 Maximiliano Malvicino y Margarita Rosario Escobar.

&nbsp;
El código y los materiales pedagógicos y de documentación originales se publican bajo la
[GNU Affero General Public License, versión 3 exclusivamente](LICENSE)
(`AGPL-3.0-only`).
Incluye los prompts, las evaluaciones y los textos de referencia redactados para el proyecto.

&nbsp;
Podés usar, estudiar, modificar y redistribuir estos materiales, incluso con fines comerciales,
conforme a la licencia.
Si ofrecés una versión modificada como servicio web, la sección 13 exige ofrecer a sus usuarios
el código fuente correspondiente, sin cargo.

- **Código desplegado:**
  los enlaces del pie del chatbot apuntan al código y a la licencia del commit del frontend.
  La [API publica su propio enlace](https://fisicamente-api.amplivec.com/source)
  para identificar su código incluso si ambos componentes se despliegan o restauran por separado.
- **Materiales excluidos:**
  el nombre, las marcas y los recursos de identidad visual, incluido el favicon,
  no se licencian bajo AGPL.
  Las obras bibliográficas citadas y demás materiales de terceros conservan sus propios derechos
  y licencias.
  Las conversaciones, los datos personales, las credenciales y los servicios externos tampoco
  quedan comprendidos en la licencia.
- **Dependencias:**
  las herramientas de desarrollo y compilación conservan las licencias declaradas en
  [`package-lock.json`](package-lock.json).
  El navegador recibe código auxiliar de Vite bajo licencia MIT;
  el [aviso correspondiente](apps/frontend/public/third-party-notices.txt)
  se publica junto al frontend.
