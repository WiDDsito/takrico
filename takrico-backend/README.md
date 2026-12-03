# Ta K Rico backend

API HTTP para la carta de Ta K Rico. La primera integración consulta PostgreSQL y entrega al frontend los productos publicados, los precios por presentación y el estado de atención.

## Desarrollo local

Requisitos. Node.js 24 o superior, PostgreSQL y el cliente `psql`. Crea una base local vacía llamada `takrico` con un usuario autorizado a crear tablas en ella. Ajusta `DATABASE_URL` en `.env` con las credenciales locales.

```sh
npm ci
cp .env.example .env
```

Aplica la migración inicial una vez en la base vacía y carga, si quieres, los cuatro productos de ejemplo de la cartilla. Sustituye la URL de los comandos por la que configuraste en `.env`.

```sh
psql -v ON_ERROR_STOP=1 'postgresql://localhost:5432/takrico' -f db/migrations/001_create_menu.sql
psql -v ON_ERROR_STOP=1 'postgresql://localhost:5432/takrico' -f db/migrations/002_admin_and_store.sql
psql -v ON_ERROR_STOP=1 'postgresql://localhost:5432/takrico' -f db/migrations/003_menu_media.sql
psql -v ON_ERROR_STOP=1 'postgresql://localhost:5432/takrico' -f db/migrations/004_store_hours.sql
psql -v ON_ERROR_STOP=1 'postgresql://localhost:5432/takrico' -f db/migrations/005_order_tracking.sql
psql -v ON_ERROR_STOP=1 'postgresql://localhost:5432/takrico' -f db/seed-example.sql
# Configura JWT_SECRET y ADMIN_ORIGIN como se indica abajo.
npm run dev
curl -fsS http://127.0.0.1:3000/api/menu
```

| Comando | Uso |
| --- | --- |
| `npm run dev` | Inicia la API local y recarga al modificar el código. |
| `npm test` | Prueba el contrato HTTP con Fastify y un repositorio de prueba. |
| `npm run typecheck` | Verifica los tipos de TypeScript. |
| `npm run build` | Compila en `dist/`. |
| `npm start` | Ejecuta la compilación. |

## API

- `GET /health` devuelve `{"status":"ok"}` cuando el proceso responde.
- `GET /api/menu` devuelve `currency` (`PEN`), `isOpen` (booleano) y `products` (lista de productos publicados). La carta se puede leer con el local cerrado. El estado inicial es cerrado.
- Cada producto tiene `id`, `category`, `name`, `description` (texto o `null`), `presentations` y `sauces` (lista de nombres). `imageUrl` contiene un enlace HTTPS o `null`. Una presentación contiene `id`, `label` (texto o `null` para una presentación sin nombre) y `priceCents` (entero). Por ejemplo, `1600` equivale a S/ 16.00.
- La ruta responde `503` con `{"code":"MENU_UNAVAILABLE"}` cuando no se puede consultar la carta.

## Arquitectura

`src/domain` define el modelo de la carta. `src/application` contiene el caso de uso y el contrato del repositorio. `src/http` e `src/infrastructure` adaptan Fastify y PostgreSQL a ese contrato. `src/main.ts` conecta las dependencias y administra el ciclo de vida del proceso. [ADR 001](docs/decisions/001-fastify-postgresql.md)

## Administración y pedidos

En una instalación existente con las migraciones 001 a 004 aplicadas, ejecuta únicamente la migración 005 en la base de TakRico. Configura un `JWT_SECRET` aleatorio de al menos 32 bytes (puedes generarlo con `openssl rand -hex 32`) y `ADMIN_ORIGIN` con el origen exacto del frontend. Conserva el secreto entre reinicios. En desarrollo usa el proxy de Vite en `http://127.0.0.1:5173`. En producción sirve el frontend y la API en el mismo origen HTTPS y desactiva el buffering del proxy para SSE.

Para crear el primer administrador configura `ADMIN_USERNAME` y `ADMIN_PASSWORD` temporalmente en el entorno del seed. La contraseña admite un mínimo de 12 caracteres y hasta 72 bytes. Ejecuta `npm run seed:admin` y retira la contraseña del entorno. El seed conserva cualquier usuario existente. Los administradores de la versión anterior deben usar este seed para obtener una identidad IAM.

Los JWT duran cinco minutos. La sesión renovable expira a las ocho horas del login. El refresh rota en cada renovación y viaja en una cookie Secure y HttpOnly. El cierre de sesión revoca también el acceso de los JWT de esa sesión. Las rutas administrativas consultan el rol vigente y los permisos en PostgreSQL.

| Ruta | Contrato |
| --- | --- |
| `GET /api/store` | Perfil público del local con `isOpen`, `locationUrl`, `whatsappPhone`, `menuText` y `menuImageUrl`. |
| `POST /api/auth/login` | Recibe `{ username, password }` y devuelve `accessToken`, rol y permisos. |
| `POST /api/auth/refresh` | Renueva el acceso mediante la cookie. |
| `GET /api/admin/session` | Comprueba si la sesión está activa. |
| `POST /api/auth/logout` | Revoca la sesión y borra la cookie. |
| `GET /api/admin/store` | Lee el perfil con la sesión activa. |
| `PUT /api/admin/store` | Guarda el perfil completo indicado arriba. |
| `GET /api/admin/products` | Devuelve los productos, incluidos los ocultos, en `{ products }`. |
| `PUT /api/admin/products/:id` | Crea o actualiza un producto. Recibe `category`, `name`, `description`, `imageUrl`, `isAvailable`, `presentations` y `sauces`. El identificador va en la ruta y se conserva para editarlo. |
| `POST /api/pickup/prepare` | Revalida el pedido para recojo y devuelve el mensaje para WhatsApp. |

Envía un archivo binario de hasta 8 MB a `POST /api/admin/media` con sesión. El servidor decodifica y guarda la imagen como WebP en PostgreSQL. El resultado contiene un enlace `/api/media/:id` que se puede guardar en `imageUrl` o `menuImageUrl`. Estos campos también aceptan enlaces HTTPS y `null` para quitar la foto. Los textos de la carta se muestran como texto plano.

El pedido recibe `{ paymentMethod, items }`, donde `paymentMethod` es `in_store`, `yape` o `plin`. Cada elemento lleva `productId`, `presentationId`, `expectedPriceCents`, `quantity` y `sauces`. La respuesta incluye `totalCents`, `message`, `whatsappPhone`, `whatsappUrl` y `payment`. Si el enlace resulta demasiado largo, `whatsappUrl` es `null` y el frontend puede ofrecer copiar el mensaje. Si la carta cambió o la atención está cerrada, la API responde `409` con `MENU_CHANGED` o `STORE_CLOSED`. El cliente envía el pedido en WhatsApp.

`PAYMENT_PHONE` y `PAYMENT_HOLDER` configuran el destinatario de Yape y Plin. El titular puede quedar vacío mientras se confirma. El administrador gestiona el WhatsApp de contacto desde el dashboard. El número de pago se configura mediante `PAYMENT_PHONE`.

La carga completa de la carta está en `db/seed-catalog.sql`. Úsala para preparar una base nueva en lugar del catálogo de ejemplo.

## Seguimiento

| Ruta | Acceso y uso |
| --- | --- |
| `POST /api/orders` | Público. Envía los campos de la cotización más `request_id` (UUID aleatorio por envío), `mode` (pickup o delivery), `customer`, `address` y `notes`. Devuelve `order_id`, `tracking_token` y datos para WhatsApp. Reutiliza el mismo UUID si reintentas el mismo envío. |
| `GET /api/orders/:id` y `GET /api/orders/:id/events` | Requieren el encabezado `X-Tracking-Token` de esa orden. La consulta pública incluye modalidad, estado y fechas. |
| `GET /api/admin/orders` | ADMIN con `orders:read_all`. Admite `status`, `mode` y `page` desde cero, con páginas de 50. |
| `GET /api/admin/orders/events` | Canal SSE con JWT Bearer y el mismo permiso de lectura. |
| `PATCH /api/admin/orders/:id/status` | ADMIN con `orders:update_status`. Recibe `{"status":"EN_PREPARACION"}`. Una transición inválida devuelve 409. |

PostgreSQL notifica los cambios confirmados mediante LISTEN/NOTIFY. El evento SSE inicial y cada cambio indican al cliente que consulte el estado vigente. El frontend reconecta al perder la conexión. Un pedido en preparación pasa a listo para recoger o en camino según su modalidad, y luego a entregado.

La prueba de integración en `test/order-tracking.test.ts` crea y completa pedidos. Para ejecutarla usa una instalación desechable con el catálogo de ejemplo y el local abierto. Configura `TRACKING_TEST_ORIGIN`, `TRACKING_TEST_USER` y `TRACKING_TEST_PASSWORD` antes de ejecutar `npm test`.

## Invitaciones y recuperación

Aplica las migraciones 006 y 007 después de la 005. El rol SQL del backend necesita SELECT, INSERT y UPDATE en admin_invitations y password_reset_tokens, además de poder actualizar users.password_hash. En /admin/team un administrador puede crear y revocar invitaciones de 24 horas. El destinatario usa el enlace en /admin/invite.

En /admin/forgot-password se solicita un enlace de 30 minutos. Para desarrollo local con ADMIN_ORIGIN en loopback, el servidor escribe el enlace en su consola cuando no dispone de entrega SMTP para el usuario. En producción configura SMTP_URL y SMTP_FROM. Las cuentas con correo como usuario reciben el enlace allí. Configura ADMIN_RECOVERY_EMAIL para la cuenta base indicada por ADMIN_USERNAME. Las demás cuentas con usuario sin correo requieren un canal de recuperación configurado antes de usar SMTP. El restablecimiento invalida las sesiones y enlaces anteriores.

En instalaciones vacías configura ADMIN_SETUP_CODE con un secreto aleatorio de al menos 32 bytes. La opción de configuración inicial en /admin/login permite crear el primer administrador.
