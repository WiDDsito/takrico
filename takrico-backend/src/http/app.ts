import Fastify from 'fastify'
import { getMenu } from '../application/get-menu.ts'
import type { MenuRepository } from '../application/get-menu.ts'
import { preparePickup } from '../application/prepare-pickup.ts'
import type { PaymentDetails, PickupContext, PickupRequest } from '../application/prepare-pickup.ts'
import type { StoreProfile } from '../domain/menu.ts'
import { registerAdmin } from './admin-routes.ts'
import type { AdminDependencies } from './admin-routes.ts'
import { mediaIdPattern } from '../application/menu-media.ts'
import type { MenuMedia } from '../application/menu-media.ts'
import { object, pickupSchema } from './schemas.ts'

interface AppDependencies {
  menuRepository: MenuRepository
  logger?: boolean
  admin?: AdminDependencies
  store?: { getStore(): Promise<StoreProfile> }
  pickup?: { getContext(): Promise<PickupContext>; transfer: PaymentDetails }
  production?: boolean
  media?: MenuMedia
}

export function buildApp({ menuRepository, logger = false, admin, store, pickup, production, media }: AppDependencies) {
  const app = Fastify({
    logger: logger ? {serializers:{req(request){return {method:request.method,url:request.url?.replace(/(invitations\/validate\/)[^?/]*/, '$1[redacted]')}}}} : false,
    bodyLimit: 64 * 1024,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  })

  app.addHook('onRequest', async (_request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header('X-Frame-Options', 'DENY')
    reply.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
    if (production) reply.header('Strict-Transport-Security', 'max-age=31536000')
  })

  app.setErrorHandler((error, request, reply) => {
    const status = error instanceof Error && 'statusCode' in error ? error.statusCode : undefined
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return reply.code(status).send({ code: error instanceof Error && 'publicCode' in error ? error.publicCode : 'INVALID_REQUEST' })
    }
    request.log.error({ err: error }, 'Request failed')
    return reply.code(500).send({ code: 'INTERNAL_ERROR' })
  })

  app.get('/health', async () => ({ status: 'ok' }))

  app.get('/api/menu', async (request, reply) => {
    reply.header('Cache-Control', 'no-store')

    try {
      return await getMenu(menuRepository)
    } catch (error) {
      request.log.error({ err: error }, 'Failed to read the menu')
      return reply.code(503).send({ code: 'MENU_UNAVAILABLE' })
    }
  })

  if (store) {
    app.get('/api/store', async (_request, reply) => {
      reply.header('Cache-Control', 'no-store')
      return store.getStore()
    })
  }

  if (pickup) {
    app.post<{ Body: PickupRequest }>('/api/pickup/prepare', { schema: { body: pickupSchema } },
      async (request, reply) => {
        reply.header('Cache-Control', 'no-store')
        const result = preparePickup(await pickup.getContext(), request.body, pickup.transfer)
        if ('code' in result) return reply.code(409).send(result)
        return result
      },
    )
  }

  if (media) {
    app.get<{ Params: { id: string } }>('/api/media/:id', {
      schema: { params: object({ id: { type: 'string', pattern: '^' + mediaIdPattern + '$' } }) },
    }, async (request, reply) => {
      const image = await media.get(request.params.id)
      if (!image) return reply.code(404).send({ code: 'IMAGE_NOT_FOUND' })
      return reply.header('Cache-Control', 'public, max-age=31536000, immutable')
        .type('image/webp').send(image)
    })
  }

  if (admin) app.register(async (routes) => registerAdmin(routes, admin), { prefix: '/api/admin' })

  return app
}
