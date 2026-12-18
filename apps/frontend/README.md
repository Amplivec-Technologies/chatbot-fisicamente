# Frontend

Aplicación web adaptable del chatbot, desarrollada con Vite y TypeScript sin un
framework de interfaz. La conversación se comunica con la API configurada y
preserva la identidad, descripción y frases iniciales de FísicaMente.

## Configuracion local

Crear el archivo local de configuracion antes de iniciar la aplicacion:

```sh
cp .env.example .env.local
```

Solo se permiten variables publicas con prefijo `VITE_`. Las credenciales de
proveedores de IA pertenecen al backend y nunca deben agregarse aqui.

## Desarrollo

Desde la raíz del repositorio:

```sh
npm run dev --workspace @fisicamente/frontend
```

Vite mostrará la dirección del servidor en la terminal. Por defecto, la
aplicación estará disponible en [http://localhost:5173](http://localhost:5173).

Para acceder desde otro dispositivo conectado a la misma red local:

```sh
npm run dev --workspace @fisicamente/frontend -- --host
```

En ese caso, abrir en el otro dispositivo la dirección de red que Vite muestra
en la terminal.

## Verificación

```sh
npm run check --workspace @fisicamente/frontend
```

Para ejecutar solamente las pruebas automatizadas:

```sh
npm run test --workspace @fisicamente/frontend
```

## Despliegue

El frontend se publica con la version actual de Cloudflare Pages sobre Workers
Static Assets. `VITE_API_URL` debe contener el origen HTTPS de produccion durante
la compilacion:

```sh
VITE_API_URL=https://api.example.com npm run deploy --workspace @fisicamente/frontend
```

La publicacion normal se realiza mediante el workflow coordinado de produccion;
este comando queda disponible para recuperacion operativa controlada.
Cloudflare Pages aplica las cabeceras de seguridad declaradas en
`public/_headers` al contenido publicado.

## Estados y errores

La interfaz bloquea envios duplicados mientras una consulta esta en proceso y
muestra un indicador accesible. Los errores del backend se traducen a mensajes
comprensibles sin mostrar detalles internos.

Las solicitudes vencen a los 100 segundos. Cuando el contrato indica
`retryable: true`, la interfaz ofrece **Reintentar** y reutiliza el mismo
`requestId`; no se realizan reintentos automaticos. Esto permite recuperar una
respuesta ya procesada sin duplicar mensajes ni consumo del proveedor.
