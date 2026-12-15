# Frontend

Aplicacion web del chatbot. Este workspace alojara la interfaz adaptable y el
cliente HTTP que se comunica con la API.

## Configuracion local

Crear el archivo local de configuracion antes de iniciar la aplicacion:

```sh
cp .env.example .env.local
```

Solo se permiten variables publicas con prefijo `VITE_`. Las credenciales de
proveedores de IA pertenecen al backend y nunca deben agregarse aqui.
