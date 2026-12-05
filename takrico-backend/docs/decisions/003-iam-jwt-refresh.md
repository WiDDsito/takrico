# ADR 003 · IAM con JWT y refresh rotativo

## Estado

Aplicado. Reemplaza el [ADR 002](002-admin-sessions.md).

## Contexto

El panel admite varios administradores, invitaciones, recuperación de contraseña y actualizaciones de pedidos mediante SSE. El frontend y la API se sirven en el mismo origen.

## Decisión

- El login compara la contraseña con bcrypt y emite un JWT HS256 de cinco minutos. El frontend conserva ese JWT en memoria y lo envía como Bearer. La API comprueba la firma, el vencimiento, la sesión y los permisos vigentes.
- PostgreSQL guarda un hash del token de renovación y el vencimiento fijo de ocho horas. La renovación intercambia el token en una sola actualización. El cierre de sesión elimina la fila que también enlaza el JWT con la sesión.
- El navegador recibe la renovación en una cookie HttpOnly, SameSite=Strict y restringida a `/api/auth`. HTTPS usa el prefijo `__Secure-` y el atributo Secure. HTTP local usa el nombre sin prefijo. Las mutaciones administrativas y de acceso validan el origen exacto.
- Las invitaciones de 24 horas y los enlaces de recuperación de 30 minutos usan tokens aleatorios con hash en PostgreSQL. El alta con invitación consume el token en la misma transacción que crea el usuario. Restablecer la contraseña revoca todas las sesiones y enlaces del usuario.
- La migración 008 elimina la tabla `admin_sessions` del sistema anterior. IAM conserva sus propias sesiones en `refresh_sessions`.

## Consecuencias

Revocar una sesión en PostgreSQL invalida su acceso antes del vencimiento del JWT. La API comprueba la sesión en cada solicitud autenticada. Los streams administrativos se cierran al vencer el JWT utilizado para abrirlos. Los límites de intentos por IP se aplican en cada instancia de la API.
