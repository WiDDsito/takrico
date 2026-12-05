# TakRico

Plataforma web gastronómica de Ta K Rico, en Av. Venezuela 949, Bellavista. Incluye una carta pública, pedidos por WhatsApp, seguimiento en tiempo real y un panel para gestionar pedidos, productos, datos del local y accesos administrativos.

## Estructura

- [takrico-front](takrico-front/README.md) contiene la aplicación React con TypeScript, Vite, React Bits y Anime.js.
- [takrico-backend](takrico-backend/README.md) contiene la API Fastify, las migraciones PostgreSQL y el módulo de identidad y acceso (IAM).

## Desarrollo local

Requiere Node.js 24 o superior, npm, PostgreSQL y el cliente `psql`.

1. Crea una base PostgreSQL local llamada `takrico`. En `takrico-backend`, copia `.env.example` a `.env` si aún no existe. Configura `DATABASE_URL`, un `JWT_SECRET` aleatorio de al menos 32 bytes y `ADMIN_ORIGIN=http://127.0.0.1:5173`. Puedes generar el secreto con `openssl rand -hex 32`.
2. Aplica las [migraciones SQL](takrico-backend/db/migrations) pendientes en orden, de la `001` a la `008`. En una base nueva puedes cargar la carta con [seed-catalog.sql](takrico-backend/db/seed-catalog.sql).
3. Desde la raíz, inicia la API en una terminal.

   ```sh
   cd takrico-backend
   npm ci
   npm run dev
   ```

4. En otra terminal, inicia el frontend desde la raíz.

   ```sh
   cd takrico-front
   npm ci
   npm run dev
   ```

Vite redirige las solicitudes de `/api` al puerto `3000`. Si la API escucha en otro puerto, ajusta `TAKRICO_API_TARGET` en el entorno del frontend.

## Rutas locales

| Vista | URL |
| --- | --- |
| Carta | [127.0.0.1:5173/](http://127.0.0.1:5173/) |
| Seguimiento de pedidos | [127.0.0.1:5173/mi-pedido](http://127.0.0.1:5173/mi-pedido) |
| Acceso administrativo | [127.0.0.1:5173/admin/login](http://127.0.0.1:5173/admin/login) |
| Registro administrativo | [127.0.0.1:5173/admin/register](http://127.0.0.1:5173/admin/register) |
| Recuperación de contraseña | [127.0.0.1:5173/admin/forgot-password](http://127.0.0.1:5173/admin/forgot-password) |
| Panel administrativo | [127.0.0.1:5173/admin](http://127.0.0.1:5173/admin) |
| Gestión de invitaciones | [127.0.0.1:5173/admin/team](http://127.0.0.1:5173/admin/team) |
| Estado de la API | [127.0.0.1:3000/health](http://127.0.0.1:3000/health) |
| Catálogo en JSON | [127.0.0.1:3000/api/menu](http://127.0.0.1:3000/api/menu) |

## Cuentas y pedidos

- Puedes configurar `ADMIN_USERNAME` y ejecutar `npm run seed:admin` desde el backend. El comando solicita la contraseña si se ejecuta en una terminal interactiva.
- Las cuentas siguientes se crean con una invitación válida o una sesión administrativa. El registro inicia sesión automáticamente y abre el panel. Las invitaciones vencen en 24 horas.
- Los enlaces de recuperación vencen en 30 minutos. En desarrollo local pueden aparecer en la consola del backend si falta SMTP. Consulta la configuración de correo en la [guía del backend](takrico-backend/README.md).
- El carrito registra el pedido y abre WhatsApp con su referencia. En **Mi pedido**, el cliente consulta su estado con el código recibido o recupera el último pedido del dispositivo. Los cambios de etapa se transmiten mediante SSE.

## Verificación

Ejecuta `npm run build` en ambos proyectos. Desde `takrico-backend`, ejecuta `npm test` para las pruebas de la API. La [guía del backend](takrico-backend/README.md) describe cómo habilitar la prueba de integración con PostgreSQL.

## PostgreSQL en Neon

Desde la raíz, `neon deploy` genera `.env.local`. La API usa `DATABASE_URL` para las consultas y `DATABASE_URL_UNPOOLED` para la conexión persistente de notificaciones. Ejecuta las migraciones con la conexión directa. Configura también `JWT_SECRET` y `ADMIN_ORIGIN` para el entorno de la API.

Instala las dependencias de ambos proyectos, ejecuta `npm run build` en la raíz e inicia la API con `npm start`. El comando carga primero `takrico-backend/.env` y luego `.env.local`. Las variables exportadas en el entorno tienen prioridad. Para servir la interfaz local usa `npm --prefix takrico-front run preview`.

## Despliegue de producción

El frontend se publica mediante Direct Upload en el proyecto `takrico` de Cloudflare Pages. Compila `takrico-front` con `npm run build` y añade al directorio `dist` los archivos `pages-worker.js` como `_worker.js` y `pages-routes.json` como `_routes.json`. El Worker reenvía `/api` y `/health` a la función de Neon. Configura `TAKRICO_API_ORIGIN` y el secreto `TAKRICO_PROXY_KEY` en el entorno de producción de Pages.

Desde la raíz, instala las dependencias de la raíz y del backend. Despliega la función `takrico` de la rama `production` con `neon deploy --env .env.deploy.local --no-env-pull`. Proporciona `JWT_SECRET` y el mismo `TAKRICO_PROXY_KEY` en el archivo local excluido de Git. Conserva los valores desplegados al publicar una nueva versión. Neon inyecta las conexiones PostgreSQL de la rama.

Verifica `https://takrico.pages.dev/health` y `https://takrico.pages.dev/api/menu` después de desplegar.
