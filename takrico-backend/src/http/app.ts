import Fastify from 'fastify'
import { getMenu } from '../application/get-menu.ts'
import type { MenuRepository } from '../application/get-menu.ts'
import { preparePickup } from '../application/prepare-pickup.ts'
import type { PaymentDetails, PickupContext, PickupRequest } from '../application/prepare-pickup.ts'
import type { StoreProfile } from '../domain/menu.ts'
import { AccessError } from '../domain/iam.ts'
import type { AccessFailure } from '../domain/iam.ts'
import { mediaIdPattern } from '../application/menu-media.ts'
import type { MenuMedia } from '../application/menu-media.ts'
import { object, pickupSchema } from './schemas.ts'

const accessErrors: Record<AccessFailure, [number, string]> = {
  SETUP_CLOSED: [403, 'SETUP_CLOSED'],
  WRONG_SETUP_CODE: [403, 'INVALID_CODE'],
  INVITATION_FORBIDDEN: [403, 'INVALID_CODE'],
  INVITATION_INVALID: [400, 'INVALID_CODE'],
  INVITATION_INACTIVE: [409, 'INVALID_CODE'],
  RESET_INVALID: [400, 'INVALID_CODE'],
  WEAK_PASSWORD: [400, 'WEAK_PASSWORD'],
  USERNAME_TAKEN: [409, 'USERNAME_TAKEN'],
  PASSWORD_MISMATCH: [400, 'PASSWORD_MISMATCH'],
}

interface AppDependencies {
  menuRepository: MenuRepository
  logger?: boolean
  store?: { getStore(): Promise<StoreProfile> }
  pickup?: { getContext(): Promise<PickupContext>; transfer: PaymentDetails }
  production?: boolean
  media?: MenuMedia
  trustProxy?: false | string | string[]
}

export function buildApp({ menuRepository, logger = false, store, pickup, production, media, trustProxy }: AppDependencies) {
  const app = Fastify({
    logger: logger ? { serializers: { req(request) {
      return { method: request.method, url: request.url?.replace(/(invitations\/validate\/)[^?/]*/, '$1[redacted]') }
    } } } : false,
    trustProxy,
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
    if (error instanceof AccessError) {
      const [status, code] = accessErrors[error.reason]
      return reply.code(status).send({ code })
    }
    const status = error instanceof Error && 'statusCode' in error ? error.statusCode : undefined
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return reply.code(status).send({ code: 'INVALID_REQUEST' })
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

  return app
}
