import { registerAccess } from './http/access.ts'
import { Pool } from 'pg'
import { postgresMenuMedia } from './infrastructure/postgres-menu-media.ts'
import { createIAM, authorizeRole } from './http/iam.ts'
import { registerOrders } from './http/order-routes.ts'
import { registerManagement } from './http/admin-routes.ts'
import { listenForOrders } from './infrastructure/order-events.ts'
import { buildApp } from './http/app.ts'
import { PostgresMenuRepository } from './infrastructure/postgres-menu-repository.ts'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) throw new Error('DATABASE_URL is required')

const port = Number(process.env.PORT ?? 3000)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535')
}

const pool = new Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 3000 })
const menuRepository = new PostgresMenuRepository(pool)
const media = postgresMenuMedia(pool)
const production = process.env.NODE_ENV === 'production'
const origin = process.env.ADMIN_ORIGIN ?? ('http://127.0.0.1:' + port)
const parsedOrigin = new URL(origin)
if (parsedOrigin.origin !== origin || (production && parsedOrigin.protocol !== 'https:') ||
    !['http:', 'https:'].includes(parsedOrigin.protocol)) {
  throw new Error('ADMIN_ORIGIN must be a valid origin with HTTPS in production')
}

const paymentPhone = process.env.PAYMENT_PHONE ?? '+51991540729'
if (!/^\+51[0-9]{9}$/.test(paymentPhone)) throw new Error('PAYMENT_PHONE must be a Peruvian phone number')

const iam = createIAM(pool, process.env.JWT_SECRET ?? '', origin)
const pickup = {
  getContext: () => menuRepository.getPickupContext(),
  transfer: { phone: paymentPhone, holder: process.env.PAYMENT_HOLDER || null },
}
const app = buildApp({ menuRepository, store: menuRepository, production, media, logger: true, pickup })
app.register(async routes => registerAccess(routes,pool,iam,origin), { prefix:'/api/iam' })
const feed = await listenForOrders(databaseUrl)
app.register(async routes => iam.register(routes), { prefix: '/api/auth' })
app.register(async routes => registerOrders(routes, pool, feed.events, iam, pickup), { prefix: '/api' })
app.register(async routes => {
  routes.addHook('onRequest', async (_req,reply) => { reply.header('Cache-Control','no-store') })
  routes.addHook('onRequest', iam.authenticateJWT)
  routes.addHook('onRequest', authorizeRole(['ADMIN']))
  routes.get('/session', async req => ({ role:req.identity!.role }))
  registerManagement(routes, menuRepository, media)
}, { prefix: '/api/admin' })
app.addHook('onClose', async () => feed.close())
pool.on('error', (error) => app.log.error({ err: error }, 'PostgreSQL connection lost'))
app.addHook('onClose', async () => pool.end())

try {
  await app.listen({ host: process.env.HOST ?? '127.0.0.1', port })
  const shutdown = async () => {
    try {
      await app.close()
    } catch (error) {
      app.log.error(error)
      process.exitCode = 1
    }
  }
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
} catch (error) {
  app.log.error(error)
  await app.close()
  process.exitCode = 1
}
