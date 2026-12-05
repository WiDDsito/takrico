# ADR 002 · Sesiones del administrador

## Estado

Reemplazado (Superseded) por [ADR 003 · IAM con JWT y refresh rotativo](003-iam-jwt-refresh.md).

## Contexto

Un administrador gestiona el contenido de un solo local. La carta pública y el dashboard comparten un backend. El acceso administrativo debe poder expirar y revocarse.

## Decisión

Configurar una cuenta del administrador desde el servidor y almacenar el hash de contraseña generado con scrypt. PostgreSQL conserva el hash de cada token de sesión y su vencimiento. La cookie usa HttpOnly, SameSite estricto y Secure al utilizar HTTPS. Las operaciones de escritura comprueban el origen exacto esperado y cada operación protegida requiere una sesión activa.

## Alternativas consideradas

Un esquema con JWT exigiría una estrategia de revocación para invalidar el acceso al cerrar sesión. Un proveedor de identidad incorporaría otro servicio. La sesión en PostgreSQL usa la base existente y permite revocación directa.

## Consecuencias

Las credenciales pueden rotarse en la configuración y las sesiones anteriores dejan de funcionar. El frontend usa un proxy del mismo origen para las rutas de la API. Si se despliegan varias instancias, el proxy debe proporcionar un límite de intentos compartido.
