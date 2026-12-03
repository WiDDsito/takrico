# Ta K Rico · Carta y administración

React con TypeScript y Vite. Requiere Node.js 24 o superior y el backend escuchando en el puerto 3000.

```sh
npm ci
npm run dev
```

La carta pública está en [127.0.0.1:5173](http://127.0.0.1:5173/) y el dashboard en [127.0.0.1:5173/admin](http://127.0.0.1:5173/admin). Configura `ADMIN_ORIGIN=http://127.0.0.1:5173` en el backend para el inicio de sesión local.

En el dashboard, elige un producto o entra a **Datos del local**, usa **Subir archivo** o **Tomar foto** y guarda los cambios. La captura abre la cámara posterior en dispositivos que implementan la captura HTML. En escritorio, el sistema puede abrir un selector de archivos.

`npm run build` genera la compilación. Sirve `dist` por HTTPS con retorno a `index.html` para las rutas de React y reenvía `/api` al backend bajo el mismo origen. Configura ese origen exacto en `ADMIN_ORIGIN`.

La carta registra el pedido al confirmar el carrito y abre WhatsApp con su referencia. En `/mi-pedido` el cliente puede recuperar el último pedido del dispositivo o pegar el código completo. En `/admin/login` se inicia la sesión de gestión. La pestaña Pedidos de `/admin` permite filtrar por modalidad y estado y avanzar cada pedido a su siguiente etapa.
