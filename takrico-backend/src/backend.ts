import { createHmac } from 'node:crypto'
import { isIP } from 'node:net'
import { Pool } from 'pg'
import { buildApp } from './http/app.ts'
import { registerBackendRoutes } from './http/backend-routes.ts'
import { listenForOrders } from './infrastructure/order-events.ts'
import { postgresIamRepository } from './infrastructure/postgres-iam-repository.ts'
import { postgresMenuMedia } from './infrastructure/postgres-menu-media.ts'
import { PostgresMenuRepository } from './infrastructure/postgres-menu-repository.ts'
import { postgresOrderRepository } from './infrastructure/postgres-order-repository.ts'
import { smtpMailer } from './infrastructure/smtp-mailer.ts'

export function parseTrustedProxies(value: string | undefined): false | string | string[] {
  if (!value || value === 'false') return false
  if (value === 'loopback') return 'loopback'

  const addresses = value.split(',').map(address => address.trim())
  for (const address of addresses) {
    const [ip, prefix, extra] = address.split('/')
    const version = isIP(ip ?? '')
    const max = version === 4 ? 32 : 128
    if (!version || extra !== undefined ||
        (prefix !== undefined && (!/^\d{1,3}$/.test(prefix) || Number(prefix) > max || Number(prefix) < 1))) {
      throw new Error('TRUST_PROXY must be false, loopback or a comma-separated list of trusted proxy IPs/CIDRs')
    }
  }
  return addresses
}

export function createBackend({ port, trustProxy }: { port: number; trustProxy?: 'loopback' }) {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) throw new Error('DATABASE_URL is required')

  const production = process.env.NODE_ENV === 'production'
  const origin = process.env.ADMIN_ORIGIN ?? ('http://127.0.0.1:' + port)
  const parsedOrigin = new URL(origin)
  if (parsedOrigin.origin !== origin || (production && parsedOrigin.protocol !== 'https:') ||
      !['http:', 'https:'].includes(parsedOrigin.protocol)) {
    throw new Error('ADMIN_ORIGIN must be a valid origin with HTTPS in production')
  }

  const jwtSecret = process.env.JWT_SECRET ?? ''
  if (Buffer.byteLength(jwtSecret) < 32) throw new Error('JWT_SECRET requires at least 32 bytes')
  const trackingSecret = process.env.TRACKING_SECRET ||
    createHmac('sha256', jwtSecret).update('takrico:order-tracking:v1').digest('hex')
  if (Buffer.byteLength(trackingSecret) < 32) throw new Error('TRACKING_SECRET requires at least 32 bytes')

  const paymentPhone = process.env.PAYMENT_PHONE ?? '+51991540729'
  if (!/^\+51[0-9]{9}$/.test(paymentPhone)) throw new Error('PAYMENT_PHONE must be a Peruvian phone number')

  const trustedProxies = trustProxy ?? parseTrustedProxies(process.env.TRUST_PROXY)
  const pool = new Pool({ connectionString: databaseUrl, keepAlive: true, connectionTimeoutMillis: 10_000 })
  const menuRepository = new PostgresMenuRepository(pool)
  const media = postgresMenuMedia(pool)
  const pickup = {
    getContext: () => menuRepository.getPickupContext(),
    transfer: { phone: paymentPhone, holder: process.env.PAYMENT_HOLDER || null },
  }
  const app = buildApp({
    menuRepository, store: menuRepository, production, media, logger: true, pickup, trustProxy: trustedProxies,
  })
  const mailer = smtpMailer({
    origin, production, smtpUrl: process.env.SMTP_URL, smtpFrom: process.env.SMTP_FROM,
    adminUsername: process.env.ADMIN_USERNAME, recoveryEmail: process.env.ADMIN_RECOVERY_EMAIL, logger: app.log,
  })
  const feed = listenForOrders(process.env.DATABASE_URL_UNPOOLED || databaseUrl, app.log)
  registerBackendRoutes(app, {
    iamRepository: postgresIamRepository(pool), orderRepository: postgresOrderRepository(pool),
    store: menuRepository, events: feed.events, media, mailer, pickup, trackingSecret,
    jwtSecret, origin, secureCookie: parsedOrigin.protocol === 'https:', setupCode: process.env.ADMIN_SETUP_CODE,
  })
  pool.on('error', error => app.log.error({ err: error }, 'PostgreSQL connection lost'))
  app.addHook('onClose', async () => {
    mailer.close()
    try {
      await feed.close()
    } finally {
      await pool.end()
    }
  })

  return app
}
