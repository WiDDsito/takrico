import type { EventEmitter } from 'node:events'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { advanceOrderStatus } from '../application/advance-order-status.ts'
import { createOrder } from '../application/create-order.ts'
import type { OrderInput, Pickup } from '../application/create-order.ts'
import { getOrderStatus } from '../application/get-order-status.ts'
import { listOrders } from '../application/list-orders.ts'
import type { OrderFilters, OrderRepository } from '../application/order-repository.ts'
import { orderStatuses } from '../domain/order.ts'
import type { OrderStatus } from '../domain/order.ts'
import { authorizeRole } from './iam.ts'
import { requireMutationOrigin } from './request-origin.ts'
import { object, pickupSchema } from './schemas.ts'

const mode = { enum: ['pickup', 'delivery'] }
const uuid = { type: 'string', format: 'uuid' }

function stream(reply: FastifyReply, events: EventEmitter, room: string, expires?: number) {
  reply.hijack()
  const res = reply.raw
  for (const [name, value] of Object.entries(reply.getHeaders())) {
    if (value !== undefined) res.setHeader(name, value)
  }
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no',
  })

  function close() {
    if (!res.writableEnded && !res.destroyed) res.end()
  }

  function write(message: string) {
    if (res.writableEnded || res.destroyed) return
    if (!res.write(message)) close()
  }

  const update = () => write('data: changed\n\n')
  const heartbeat = setInterval(() => write(': keepalive\n\n'), 15_000)
  const expiry = expires === undefined ? undefined : setTimeout(close, Math.max(1, expires * 1000 - Date.now()))
  res.once('close', () => {
    clearInterval(heartbeat)
    clearTimeout(expiry)
    events.off(room, update)
    events.off('resync', update)
    events.off('shutdown', close)
  })
  events.on(room, update)
  events.on('resync', update)
  events.on('shutdown', close)
  update()
}

interface Dependencies {
  repository: OrderRepository
  events: EventEmitter
  authenticateJWT(request: FastifyRequest, reply: FastifyReply): Promise<unknown>
  origin: string
  trackingSecret: string
  pickup: Pickup
}

export function registerOrders(app: FastifyInstance, dependencies: Dependencies) {
  const { repository, events, authenticateJWT, origin, trackingSecret, pickup } = dependencies
  let closing = false
  app.addHook('preClose', async () => {
    closing = true
    events.emit('shutdown')
  })

  function openStream(reply: FastifyReply, room: string, expires?: number) {
    if (closing) return reply.code(503).send({ code: 'SERVICE_UNAVAILABLE' })
    stream(reply, events, room, expires)
  }
  app.addHook('onRequest', async (_request, reply) => { reply.header('Cache-Control', 'no-store') })
  app.post<{ Body: OrderInput }>('/orders', { schema: { body: object({
    ...pickupSchema.properties,
    request_id: uuid,
    mode,
    customer: { type: 'string', pattern: '\\S', maxLength: 80 },
    address: { type: 'string', maxLength: 250 },
    notes: { type: 'string', maxLength: 400 },
  }) } }, async (request, reply) => {
    const result = await createOrder(repository, pickup, trackingSecret, request.body)
    if ('code' in result) return reply.code(result.code === 'INVALID_REQUEST' ? 400 : 409).send(result)
    return reply.code(201).send(result)
  })

  const schema = { params: object({ id: uuid }) }
  app.get<{ Params: { id: string } }>('/orders/:id', { schema }, async (request, reply) => {
    const order = await getOrderStatus(repository, request.params.id, request.headers['x-tracking-token'])
    return order ?? reply.code(404).send({ code: 'ORDER_NOT_FOUND' })
  })
  app.get<{ Params: { id: string } }>('/orders/:id/events', { schema }, async (request, reply) => {
    const order = await getOrderStatus(repository, request.params.id, request.headers['x-tracking-token'])
    if (!order) return reply.code(404).send({ code: 'ORDER_NOT_FOUND' })
    return openStream(reply, order.order_id)
  })

  app.register(async admin => {
    admin.addHook('onRequest', requireMutationOrigin(origin))
    admin.addHook('onRequest', authenticateJWT)
    const read = authorizeRole(['ADMIN'], 'orders:read_all')
    admin.get<{ Querystring: OrderFilters & { page?: string } }>('/', {
      preHandler: read,
      schema: { querystring: { type: 'object', additionalProperties: false, properties: {
        status: { enum: orderStatuses }, mode, page: { type: 'string', pattern: '^[0-9]{1,6}$' },
      } } },
    }, async request => listOrders(repository, request.query, Number(request.query.page ?? 0)))
    admin.get('/events', { preHandler: read }, async (request, reply) => {
      return openStream(reply, 'all', request.identity!.exp)
    })
    admin.patch<{ Params: { id: string }; Body: { status: OrderStatus } }>('/:id/status', {
      preHandler: authorizeRole(['ADMIN'], 'orders:update_status'),
      schema: { ...schema, body: object({ status: { enum: orderStatuses } }) },
    }, async (request, reply) => {
      const order = await advanceOrderStatus(repository, request.params.id, request.body.status)
      return order ?? reply.code(409).send({ code: 'INVALID_TRANSITION' })
    })
  }, { prefix: '/admin/orders' })
}
