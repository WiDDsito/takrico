import type { EventEmitter } from 'node:events'
import type { FastifyInstance } from 'fastify'
import type { IamRepository } from '../application/iam-repository.ts'
import type { Pickup } from '../application/create-order.ts'
import type { MenuMedia } from '../application/menu-media.ts'
import type { StoreRepository } from '../application/manage-store.ts'
import type { OrderRepository } from '../application/order-repository.ts'
import type { RecoveryMailer } from '../application/password-recovery.ts'
import { registerAccess } from './access.ts'
import { registerManagement } from './admin-routes.ts'
import { createIAM, authorizeRole } from './iam.ts'
import { registerOrders } from './order-routes.ts'
import { requireMutationOrigin } from './request-origin.ts'

interface Dependencies {
  iamRepository: IamRepository
  mailer: RecoveryMailer
  jwtSecret: string
  origin: string
  secureCookie: boolean
  setupCode?: string
  orderRepository: OrderRepository
  events: EventEmitter
  pickup: Pickup
  trackingSecret: string
  store: StoreRepository
  media: MenuMedia
}

export function registerBackendRoutes(app: FastifyInstance, dependencies: Dependencies) {
  const { iamRepository, mailer, jwtSecret, origin, secureCookie, setupCode, store, media } = dependencies
  const { orderRepository, events, pickup, trackingSecret } = dependencies
  const iam = createIAM(iamRepository, { secret: jwtSecret, origin, secureCookie })
  app.register(async routes => registerAccess(routes, {
    repository: iamRepository, iam, origin, mailer, setupCode,
  }), { prefix: '/api/iam' })
  app.register(async routes => iam.register(routes), { prefix: '/api/auth' })
  app.register(async routes => registerOrders(routes, {
    repository: orderRepository, events, authenticateJWT: iam.authenticateJWT,
    origin, pickup, trackingSecret,
  }), { prefix: '/api' })
  app.register(async routes => {
    routes.addHook('onRequest', async (_request, reply) => { reply.header('Cache-Control', 'no-store') })
    routes.addHook('onRequest', requireMutationOrigin(origin))
    routes.addHook('onRequest', iam.authenticateJWT)
    routes.addHook('onRequest', authorizeRole(['ADMIN']))
    routes.get('/session', async request => ({ role: request.identity!.role }))
    registerManagement(routes, store, media)
  }, { prefix: '/api/admin' })
}
