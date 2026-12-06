# Ta K Rico backend

API Fastify para la carta, los pedidos y el panel administrativo de Ta K Rico. Requiere Node.js 24 o posterior, PostgreSQL y un proxy de frontend en el mismo origen para las rutas administrativas.

## Desarrollo local

1. Crea una base PostgreSQL vacía llamada `takrico`. Instala las dependencias y copia `.env.example` a `.env`.
2. Configura `DATABASE_URL`, `JWT_SECRET` (al menos 32 bytes) y `ADMIN_ORIGIN` con el origen exacto del frontend. Para Vite, usa `http://127.0.0.1:5173`.
3. Aplica las migraciones pendientes en orden con `psql -v ON_ERROR_STOP=1 "$DATABASE_URL" -f db/migrations/archivo.sql`. Puedes cargar `db/seed-example.sql` para pruebas o `db/seed-catalog.sql` para la carta completa.
4. Inicia la API con `npm run dev`. Comprueba que responde con `curl -fsS http://127.0.0.1:3000/health`.

### Migraciones

| Migración | Cambio |
| --- | --- |
| `001_create_menu.sql` | Crea las tablas de productos, presentaciones y cremas. |
| `002_admin_and_store.sql` | Añade el perfil del local y la tabla de sesiones anterior. |
| `003_menu_media.sql` | Añade imágenes WebP deduplicadas y su enlace con la carta. |
| `004_store_hours.sql` | Añade las horas de apertura y cierre. |
| `005_order_tracking.sql` | Crea usuarios, roles, sesiones renovables, pedidos y las notificaciones de cambios. |
| `006_admin_name.sql` | Añade y rellena el nombre de los usuarios existentes. |
| `007_iam_access.sql` | Crea invitaciones y tokens de recuperación. |
| `008_cleanup_legacy_sessions.sql` | Elimina la tabla de sesiones anterior a IAM. |
| `009_short_tracking_code.sql` | Agrega el código corto único para pedidos nuevos. |

### Configuración de acceso y proxy

Crea el primer administrador con `ADMIN_USERNAME` y `npm run seed:admin`. El comando solicita la contraseña si se ejecuta en una terminal interactiva y también acepta `ADMIN_PASSWORD`. Usa al menos 12 caracteres, con letras y números, y un máximo de 72 bytes. `ADMIN_NAME` toma el nombre de usuario si está vacío. El seed conserva las cuentas existentes.

En producción, `ADMIN_ORIGIN` debe usar HTTPS. Configura `TRUST_PROXY` con la IP o el CIDR de cada proxy confiable, separados por comas, o con `loopback` para un proxy local. Mantén el valor predeterminado `false` cuando la aplicación reciba tráfico directo. Configura los proxies confiables para que saneen `X-Forwarded-For` y desactiven el buffering de SSE. En la función de Neon se confía en el proxy de loopback y las solicitudes entrantes pasan por la validación de `TAKRICO_PROXY_KEY`. [Documentación de Fastify sobre `trustProxy`](https://fastify.dev/docs/v5.5.x/Reference/Server/#trustproxy)

Si usas un pooler de transacciones como el de Neon, configura `DATABASE_URL_UNPOOLED` con la conexión directa para `LISTEN/NOTIFY`. La API arranca mientras el suscriptor se conecta y reintenta los cortes con espera creciente de 1 a 30 segundos. [Documentación del cliente node-postgres](https://node-postgres.com/apis/client)

## API

Las rutas administrativas protegidas requieren `Authorization: Bearer <accessToken>`. Las mutaciones de `/api/iam`, `/api/auth` y `/api/admin` exigen el encabezado `Origin` exacto configurado en `ADMIN_ORIGIN`.

### Carta y perfil

| Ruta | Contrato |
| --- | --- |
| `GET /health` | Devuelve `{"status":"ok"}` cuando el proceso responde. |
| `GET /api/menu` | Carta, productos publicados, `currency: "PEN"` y `isOpen`. Devuelve `503 MENU_UNAVAILABLE` si falla la consulta. |
| `GET /api/store` | Perfil público con `isOpen`, `opensAt`, `closesAt`, `locationUrl`, `whatsappPhone`, `menuText` y `menuImageUrl`. |
| `GET /api/media/:id` | Devuelve una imagen WebP por su ID. |
| `POST /api/pickup/prepare` | Cotiza el carrito y devuelve `totalCents`, `message`, `payment`, `whatsappPhone` y `whatsappUrl`. El enlace es `null` si excede el límite de longitud. |

`opensAt` y `closesAt` usan `HH:mm` en `America/Lima`. El local abre desde la hora de apertura inclusive hasta la hora de cierre exclusiva. Si la apertura es posterior al cierre, la atención cruza la medianoche. Si las dos horas coinciden, el local está cerrado. La API calcula `isOpen` al leer el perfil o la carta. En `PUT /api/admin/store` acepta e ignora el campo `isOpen` que envían clientes anteriores. Si la solicitud omite alguna hora, esa hora conserva su valor.

### Identidad y acceso

| Ruta | Contrato |
| --- | --- |
| `POST /api/iam/login` | Recibe `username` y `password`. Devuelve `accessToken`, `role`, `permissions` y una cookie de renovación. |
| `POST /api/auth/login` | Alias de compatibilidad. Usa el mismo handler y contador de intentos que `/api/iam/login`. |
| `POST /api/auth/refresh` | Rota la cookie y devuelve un JWT nuevo. Reutilizar la cookie anterior devuelve 401. |
| `POST /api/auth/logout` | Revoca la sesión, invalida sus JWT y borra la cookie. Devuelve 204. |
| `POST /api/iam/register` | Recibe `username`, `password`, `confirmPassword` y una sesión ADMIN o `X-Invitation-Token`. Devuelve una sesión con estado 201. |
| `POST /api/auth/register-admin` | Sesión ADMIN. Recibe `username`, `password` y `name` opcional. Devuelve el usuario creado con estado 201. |
| `POST /api/iam/invitations` | Sesión ADMIN. Acepta un `email` opcional y devuelve el enlace y el vencimiento con estado 201. |
| `GET /api/iam/invitations` | Sesión ADMIN. Devuelve `{invitations}`. |
| `GET /api/iam/invitations/validate/:token` | Comprueba si la invitación es válida y devuelve su `email`, que puede ser `null`. |
| `DELETE /api/iam/invitations/:id` | Sesión ADMIN. Revoca una invitación vigente y devuelve 204. |
| `POST /api/iam/invitations/accept` | Recibe `token`, `username` y `password`. Consume la invitación y devuelve `201 {created: true}` sin crear sesión. |
| `POST /api/iam/forgot-password` | Recibe `username` y devuelve `{requested: true}`. |
| `POST /api/iam/reset-password` | Recibe `token` y `new_password`. Invalida los enlaces y las sesiones previas del usuario y devuelve 204. |

El JWT dura cinco minutos. La sesión renovable expira a las ocho horas del login. La cookie usa `HttpOnly` y `SameSite=Strict`. Con HTTPS se llama `__Secure-takrico_refresh` y lleva `Secure`. Con HTTP de desarrollo se llama `takrico_refresh`. Los intentos de login se limitan por IP a 10 por ventana de 15 minutos. Configuración inicial, registro, aceptación de invitaciones y recuperación comparten un límite independiente por IP. Los contadores viven en la instancia de API.

Las invitaciones vencen en 24 horas y se consumen una vez. Si llevan un correo, el usuario debe registrarse con ese correo. Los enlaces de recuperación vencen en 30 minutos. Configura `SMTP_URL`, `SMTP_FROM` y `ADMIN_RECOVERY_EMAIL` si la cuenta indicada por `ADMIN_USERNAME` usa un nombre sin correo. En desarrollo con un origen de loopback, el enlace aparece en la consola del backend cuando falta una entrega SMTP para ese usuario.

### Panel administrativo

| Ruta | Contrato |
| --- | --- |
| `GET /api/admin/session` | Devuelve el rol de la sesión activa. |
| `GET /api/admin/store` | Devuelve el perfil del local. |
| `PUT /api/admin/store` | Guarda `locationUrl`, `whatsappPhone`, `menuText`, `menuImageUrl` y las horas si se envían. Devuelve 204. |
| `GET /api/admin/products` | Devuelve `{products}`, incluidos los productos ocultos. |
| `PUT /api/admin/products/:id` | Crea o actualiza el producto con `category`, `name`, `description`, `imageUrl`, `isAvailable`, `presentations` y `sauces`. |
| `POST /api/admin/media` | Carga una imagen binaria de hasta 8 MiB. Admite JPEG, PNG, WebP, AVIF y HEIF/HEIC si el decodificador lee el archivo. Guarda como WebP y devuelve `201 {imageUrl}` o `415 INVALID_IMAGE`. |
| `GET /api/admin/orders` | Requiere `orders:read_all`. Admite `status`, `mode` y `page` desde cero. Devuelve hasta 50 pedidos y `more`. |
| `GET /api/admin/orders/events` | SSE de cambios de pedidos. Requiere `orders:read_all`. |
| `GET /api/admin/orders/sales` | Reporte de pedidos entregados. Requiere `orders:read_all`. Admite `period=day\|week\|month\|year` (día por defecto) y agrupa por fecha de creación en hora de Lima. |
| `POST /api/admin/orders/manual` | Requiere `orders:update_status`. Recibe `mode`, `customer`, `summary` y `total_cents`. Acepta `address` y `notes`. El delivery exige dirección. Devuelve `201 {order_id, short_code}`. |
| `PATCH /api/admin/orders/:id/status` | Requiere `orders:update_status`. Recibe `{status}` y devuelve el estado actualizado o `409 INVALID_TRANSITION`. |

Los campos de foto admiten un enlace HTTPS, un enlace `/api/media/:id` o `null`.

### Pedidos y seguimiento

| Ruta | Contrato |
| --- | --- |
| `POST /api/orders` | Recibe `request_id` (UUID), `mode` (`pickup` o `delivery`), `customer`, `address`, `notes`, `paymentMethod` e `items`. Devuelve `201` con `order_id`, `short_code`, `tracking_token`, `message`, `whatsappPhone` y `payment`. |
| `GET /api/orders/:id` | Devuelve ID, modalidad, estado y fechas. Requiere el encabezado `X-Tracking-Token` asociado a ese pedido. |
| `GET /api/orders/:id/events` | SSE que indica cuándo consultar el estado. Requiere el mismo encabezado `X-Tracking-Token`. |
| `GET /api/orders/track/:code` | Devuelve código, ID, modalidad, estado y fechas. Acepta el código corto con o sin `TKR-` y en minúsculas. |
| `GET /api/orders/track/:code/events` | SSE de cambios del pedido identificado por su código corto. Comparte con la consulta el límite de 30 solicitudes por IP por minuto. |

Cada artículo incluye `productId`, `presentationId`, `quantity`, `expectedPriceCents` y `sauces`. Los pagos admitidos son `yape`, `plin` y, para recojo, `in_store`. El delivery exige dirección. La API usa `PAYMENT_PHONE` y `PAYMENT_HOLDER` para las transferencias. El mensaje de WhatsApp incluye productos, total, forma de pago, cliente y las indicaciones cuando se proporcionan. Para delivery incluye la dirección.

El cliente reutiliza `request_id` al reintentar el mismo pedido. Cambiar el contenido y reutilizar el ID devuelve `409 REQUEST_CONFLICT`. Un carrito incompatible con la carta devuelve `409 MENU_CHANGED`. Fuera del horario, un pedido nuevo devuelve `409 STORE_CLOSED`. El token de seguimiento tiene 16 caracteres base64url. Los pedidos nuevos usan HMAC con `TRACKING_SECRET` si se configura o con una clave derivada de `JWT_SECRET`. Conserva la clave efectiva para que los reintentos sigan devolviendo el mismo token. Los códigos de los pedidos anteriores se mantienen válidos.

El estado avanza de `RECIBIDO` a `EN_PREPARACION`, luego a `LISTO_PARA_RECOGER` o `EN_CAMINO` según la modalidad y finalmente a `ENTREGADO`. Los streams envían un evento inicial y reciben los cambios confirmados por PostgreSQL. Al restablecer la conexión a PostgreSQL, vuelven a indicar que el cliente consulte el estado actual.

## Arquitectura y pruebas

`src/domain` define los modelos y las transiciones. `src/application` contiene los casos de uso y contratos de persistencia. `src/infrastructure` implementa PostgreSQL, la escucha de notificaciones y el transporte de correo. `src/http` adapta las rutas y presenta los eventos SSE. `src/backend.ts` conecta los componentes para el servidor local y la función de Neon. Consulta [ADR 001](docs/decisions/001-fastify-postgresql.md) y [ADR 003](docs/decisions/003-iam-jwt-refresh.md).

| Comando | Uso |
| --- | --- |
| `npm run dev` | Inicia la API y recarga al modificar el código. |
| `npm run typecheck` | Verifica los tipos de TypeScript. |
| `npm run build` | Compila en `dist/`. |
| `npm start` | Ejecuta la compilación. |
| `npm test` | Ejecuta pruebas HTTP y unitarias sin base de datos. |

Las pruebas sin PostgreSQL cubren catálogo, cotización, creación y seguimiento de pedidos, transiciones, configuración inicial, JWT, rotación y revocación, invitaciones, recuperación, edición de tienda y productos, carga AVIF y límites de intentos.

`test/order-tracking.test.ts` se activa al definir `TRACKING_TEST_ORIGIN`. Usa una instalación desechable con PostgreSQL real, catálogo de ejemplo, tienda abierta y un origen HTTPS que coincida con `ADMIN_ORIGIN`. Si la API local recibe HTTP detrás de un origen HTTPS, define ese origen en `TRACKING_TEST_ADMIN_ORIGIN`. Configura también `TRACKING_TEST_USER` y `TRACKING_TEST_PASSWORD`. La prueba crea y completa pedidos reales de esa base.
