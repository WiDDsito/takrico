import type { FastifyInstance } from 'fastify'
import { sessionTtlSeconds } from '../application/admin-session.ts'
import type { AdminAuthentication } from '../application/admin-session.ts'
import type { StoreRepository } from '../application/manage-store.ts'
import type { AdminProduct, StoreProfile } from '../domain/menu.ts'
import { imageLimit, mediaPath } from '../application/menu-media.ts'
import type { MenuMedia } from '../application/menu-media.ts'
import { idSchema, isHttpsUrl, isImageUrl, loginSchema, object, productSchema, storeSchema } from './schemas.ts'

export interface AdminDependencies {
  auth: AdminAuthentication
  store: StoreRepository
  origin: string
  secureCookie: boolean
  media?: MenuMedia
}

const attemptsWindow = 15 * 60 * 1000

export function registerAdmin(app: FastifyInstance, config: AdminDependencies) {
  const { auth, store, origin, secureCookie, media } = config
  const cookie = secureCookie ? '__Host-takrico_admin' : 'takrico_admin'
  const attempts = new Map<string, { count: number; expiresAt: number }>()
  let sweepAt = 0

  function cookieHeader(value: string, maxAge: number) {
    return cookie + '=' + value + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge +
      (secureCookie ? '; Secure' : '')
  }

  function sessionToken(header: string | undefined) {
    return header?.split(';').map((part) => part.trim())
      .find((part) => part.startsWith(cookie + '='))?.slice(cookie.length + 1) ?? ''
  }

  app.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    if (request.method !== 'GET' && request.method !== 'HEAD' && request.headers.origin !== origin) {
      return reply.code(403).send({ code: 'ORIGIN_FORBIDDEN' })
    }
  })

  app.post<{ Body: { username: string; password: string } }>(
    '/session', { schema: { body: loginSchema } },
    async (request, reply) => {
      const now = Date.now()
      if (now >= sweepAt) {
        for (const [address, attempt] of attempts) {
          if (attempt.expiresAt <= now) attempts.delete(address)
        }
        sweepAt = now + 60_000
      }

      const prior = attempts.get(request.ip)
      if ((!prior && attempts.size >= 10_000) ||
          (prior && prior.expiresAt > now && prior.count >= 10)) {
        return reply.header('Retry-After', '900').code(429).send({ code: 'TOO_MANY_ATTEMPTS' })
      }

      const attempt = prior && prior.expiresAt > now ? prior : { count: 0, expiresAt: now + attemptsWindow }
      attempt.count++
      attempts.set(request.ip, attempt)
      const { username, password } = request.body
      const token = await auth.login(username, password)

      if (!token) return reply.code(401).send({ code: 'INVALID_CREDENTIALS' })
      attempts.delete(request.ip)
      return reply.header('Set-Cookie', cookieHeader(token, sessionTtlSeconds)).code(204).send()
    },
  )

  app.register(async (protectedRoutes) => {
    protectedRoutes.addHook('onRequest', async (request, reply) => {
      if (!await auth.isActive(sessionToken(request.headers.cookie))) {
        return reply.code(401).send({ code: 'ADMIN_SESSION_REQUIRED' })
      }
    })

    protectedRoutes.get('/session', async () => ({ authenticated: true }))
    protectedRoutes.delete('/session', async (request, reply) => {
      await auth.logout(sessionToken(request.headers.cookie))
      return reply.header('Set-Cookie', cookieHeader('', 0)).code(204).send()
    })
    registerManagement(protectedRoutes, store, media)
  })
}

export function registerManagement(protectedRoutes: FastifyInstance, store: StoreRepository, media?: MenuMedia) {
  protectedRoutes.get('/store', async () => store.getStore())
  protectedRoutes.put<{ Body: StoreProfile }>('/store', { schema: { body: storeSchema } },
    async (request, reply) => {
      if (!isHttpsUrl(request.body.locationUrl) || !isImageUrl(request.body.menuImageUrl)) {
        return reply.code(422).send({ code: 'INVALID_URL' })
      }
      await store.updateStore(request.body)
      return reply.code(204).send()
    },
  )

  if (media) {
    protectedRoutes.addContentTypeParser(
      ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/avif', 'application/octet-stream'],
      { parseAs: 'buffer', bodyLimit: imageLimit },
      (_request, body, done) => done(null, body),
    )
    protectedRoutes.post<{ Body: Buffer }>('/media', { bodyLimit: imageLimit }, async (request, reply) => {
      const image = await media.normalize(request.body)
      if (!image) return reply.code(415).send({ code: 'INVALID_IMAGE' })
      return reply.code(201).send({ imageUrl: mediaPath(await media.save(image)) })
    })
  }

  protectedRoutes.get('/products', async () => ({ products: await store.listProducts() }))
  protectedRoutes.put<{ Params: { id: string }; Body: Omit<AdminProduct, 'id'> }>(
    '/products/:id', { schema: { params: object({ id: idSchema }), body: productSchema } },
    async (request, reply) => {
      const { presentations, imageUrl } = request.body
      if (!isImageUrl(imageUrl)) return reply.code(422).send({ code: 'INVALID_URL' })
      if (new Set(presentations.map(({ id }) => id)).size !== presentations.length) {
        return reply.code(422).send({ code: 'DUPLICATE_PRESENTATION' })
      }
      await store.saveProduct({ ...request.body, id: request.params.id })
      return reply.code(204).send()
    },
  )
}
