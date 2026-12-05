import type { FastifyInstance } from 'fastify'
import type { StoreRepository, StoreUpdate } from '../application/manage-store.ts'
import type { AdminProduct } from '../domain/menu.ts'
import { imageLimit, mediaPath } from '../application/menu-media.ts'
import type { MenuMedia } from '../application/menu-media.ts'
import { idSchema, isHttpsUrl, isImageUrl, object, productSchema, storeSchema } from './schemas.ts'

export function registerManagement(protectedRoutes: FastifyInstance, store: StoreRepository, media?: MenuMedia) {
  protectedRoutes.get('/store', async () => store.getStore())
  protectedRoutes.put<{ Body: StoreUpdate & { isOpen?: boolean } }>('/store', { schema: { body: storeSchema } },
    async (request, reply) => {
      if (!isHttpsUrl(request.body.locationUrl) || !isImageUrl(request.body.menuImageUrl)) {
        return reply.code(422).send({ code: 'INVALID_URL' })
      }
      const { isOpen: _isOpen, ...settings } = request.body
      await store.updateStore(settings)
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
