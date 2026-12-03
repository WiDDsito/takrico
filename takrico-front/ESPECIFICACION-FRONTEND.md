# Takrico · Especificación del frontend

**Estado:** propuesta para revisión previa a la implementación.

## Objetivo y punto de partida

Organizar por dominio funcional el frontend de Ta K Rico, que ya usa React, TypeScript y Vite y consume la API Fastify. La carta pública vive en `/` y el panel en `/admin`. Hoy las vistas concentran buena parte de la interfaz y de las peticiones, y `src/api.ts` reúne tanto el cliente HTTP como los tipos. La reorganización busca que cada flujo se pueda modificar y verificar en su propio módulo mientras conserva el comportamiento actual.

## Alcance funcional

| Dominio propuesto | Capacidades incluidas | Contrato actual de la API |
| --- | --- | --- |
| `catalog` | Mostrar la carta, agrupar y filtrar por categoría, buscar productos y mostrar presentaciones y precios en PEN. Mostrar la carta también con el local cerrado. | `GET /api/menu` |
| `store` | Mostrar información pública del local y editar sus datos desde el panel, incluido el estado de atención. | `GET /api/store`, `GET /api/admin/store`, `PUT /api/admin/store` |
| `pickup` | Elegir presentaciones y salsas, agregar y quitar ítems, seleccionar el medio de pago y preparar el pedido para continuar en WhatsApp. Si cambian los precios o la disponibilidad, revisar el pedido antes de confirmarlo. | `POST /api/pickup/prepare` |
| `admin-session` | Iniciar, consultar y cerrar la sesión del panel. Recuperar el acceso cuando expire la sesión. | `POST /api/admin/session`, `GET /api/admin/session`, `DELETE /api/admin/session` |
| `catalog-admin` | Buscar, crear y editar productos del panel, con disponibilidad, presentaciones, precios, salsas e imagen. | `GET /api/admin/products`, `PUT /api/admin/products/:id` |
| `media` | Seleccionar un archivo o intentar capturar una foto según el dispositivo, subirla desde el panel y reutilizar la URL devuelta en el producto o local. | `POST /api/admin/media`, `GET /api/media/:id` |

Quedan fuera de esta etapa el cobro en línea, el seguimiento de pedidos, la eliminación de productos por API, cambios de base de datos, un rediseño visual integral y el despliegue. El pedido para recojo se prepara en la aplicación y se envía por WhatsApp mediante acción del cliente.

## Arquitectura propuesta

```text
src/
├── main.tsx
├── App.tsx
├── api/
│   └── client.ts
├── components/
├── pages/
│   ├── CatalogPage.tsx
│   └── AdminPage.tsx
└── features/
    ├── catalog/
    │   ├── components/
    │   ├── hooks/
    │   ├── services/
    │   └── types/
    ├── store/
    ├── pickup/
    ├── admin-session/
    ├── catalog-admin/
    └── media/
```

- `main.tsx` monta React. `App.tsx` resuelve las rutas actuales y delega la composición de cada pantalla a `pages/`. Con dos rutas se propone conservar la resolución existente.
- `api/client.ts` concentra el prefijo `/api`, Fetch, las credenciales del mismo origen y el tratamiento de respuestas JSON, errores y respuestas vacías `204`. Debe permitir cuerpos binarios para imágenes.
- Cada dominio posee sus componentes, sus tipos de API, sus peticiones y los hooks que necesite. En catálogo, un servicio consulta el menú y un hook puede coordinar carga, recarga y error. La búsqueda y el filtro operan sobre los datos cargados.
- `components/` reúne UI genérica cuando exista reutilización concreta. Un editor de presentaciones pertenece a `catalog-admin` y el selector de fotos a `media`. Las demás carpetas internas se crean cuando tengan una responsabilidad concreta.
- Las páginas pueden combinar dominios. El recojo usa los tipos públicos del catálogo cuando corresponde. Los editores utilizan la interfaz de carga de `media`. El panel compone la sesión y los editores. Los dominios exponen sus contratos sin depender de las páginas ni de módulos internos de otros dominios.
- Se propone reutilizar Fetch y el estado de React. Una librería de enrutamiento, de caché o de estado global queda sujeta a una necesidad concreta durante la implementación.

## Restricciones de integración

- **Desarrollo.** Node.js 24 o superior. Vite escucha en `127.0.0.1:5173` y reenvía `/api` a Fastify en `127.0.0.1:3000` por defecto. `TAKRICO_API_TARGET` permite ajustar el destino. PostgreSQL se conecta desde el backend.
- **Sesión.** El backend controla acceso con cookie HTTP-only. Las operaciones de escritura del panel verifican que el origen coincida con `ADMIN_ORIGIN`, que en desarrollo debe ser `http://127.0.0.1:5173`. Una respuesta `401` de una ruta protegida lleva al inicio de sesión.
- **Producción.** Servir por HTTPS, enrutar `/api` hacia Fastify bajo el mismo origen y devolver `index.html` para las rutas del frontend. Configurar en el backend el origen exacto del panel.
- **Validación.** El servidor tiene la última palabra sobre precios en céntimos, salsas, disponibilidad y estado del local. La UI debe comunicar conflictos y permitir actualizar el pedido sin enviar un duplicado.
- **Imágenes.** El contrato de carga actual usa un cuerpo binario y admite hasta 8 MB. La captura de cámara depende del dispositivo y del navegador. El selector de archivos sigue disponible.
- **Interfaz.** Mantener la navegación por teclado, los controles etiquetados, mensajes visibles de carga, vacío y error, y el funcionamiento de la carta y el panel en móvil.

## Criterios de aceptación para la implementación

- Abrir `/` carga la carta y los datos del local a través del proxy de Vite. La búsqueda y el filtro funcionan, y el cierre del local deshabilita el recojo mientras la carta sigue disponible.
- Preparar un pedido válido presenta el resultado del backend y permite continuar a WhatsApp. Si el backend rechaza el precio o la disponibilidad, el usuario puede revisar el pedido.
- Abrir `/admin` directamente permite iniciar sesión. Se pueden guardar cambios del local y de productos, usar una imagen subida y cerrar sesión. Una sesión expirada vuelve a mostrar el acceso.
- Las llamadas HTTP pasan por servicios del dominio y comparten el cliente base. Los tipos públicos y administrativos conservan sus contratos vigentes.
- `npm run build` completa la comprobación de TypeScript y la compilación. La verificación manual con el backend local cubre los flujos público y administrativo, incluidos carga, error y pantalla estrecha.

## Orden propuesto de integración

1. Extraer el cliente HTTP y la composición de rutas, y migrar la carta y los datos públicos del local.
2. Extraer el flujo de recojo y verificar la preparación del pedido y los conflictos.
3. Extraer la sesión, los editores del panel y la carga de imágenes. Verificar los flujos completos y la compilación.
