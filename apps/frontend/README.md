# Frontend

Aplicación web adaptable del chatbot, desarrollada con Vite y TypeScript sin un
framework de interfaz. En esta etapa la conversación utiliza una respuesta local
simulada y no se comunica con la API.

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
