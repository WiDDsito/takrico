# ADR 001 · Fastify y PostgreSQL para la API de la carta

## Estado

Aplicado en la primera integración.

## Fecha

1 de diciembre de 2026.

## Contexto

La carta móvil consulta productos con presentaciones y precios propios, cremas y un estado de atención compartido. El panel del dueño usará el mismo catálogo. El proyecto establece Node.js con TypeScript y PostgreSQL y permite elegir Fastify o Express.

## Decisión

Usar Fastify para HTTP y el cliente `pg` para PostgreSQL. El caso de uso depende de una interfaz de repositorio definida en la capa de aplicación. El punto de entrada conecta los adaptadores.

El esquema mantiene productos, presentaciones y cremas en tablas relacionadas. Cada precio se almacena como un entero en céntimos. Una consulta lee el catálogo y el estado de atención juntos.

## Alternativas consideradas

- Express es viable para servir las mismas rutas. Fastify permite probar el contrato HTTP mediante inyección de solicitudes con el propio framework. [Guía de pruebas de Fastify](https://fastify.dev/docs/latest/Guides/Testing/)
- Un ORM facilitaría operaciones repetitivas al crecer el panel. En esta primera integración, una consulta en el adaptador y una migración SQL cubren la lectura y el esquema. [Pool de node-postgres](https://node-postgres.com/features/pooling)

## Consecuencias

Las pruebas HTTP pueden sustituir el repositorio. La consulta y las migraciones SQL se mantienen en el adaptador y en `db/`. El frontend recibe precios en céntimos y el estado de atención en la misma respuesta.
