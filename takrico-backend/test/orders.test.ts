import assert from 'node:assert/strict'
import { createHash, createHmac, randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { NewOrder, OrderRepository } from '../src/application/order-repository.ts'
import type { OrderInput } from '../src/application/create-order.ts'
import type { PaymentMethod } from '../src/application/prepare-pickup.ts'
import type { OrderMode, OrderStatus, OrderStatusView } from '../src/domain/order.ts'
import { buildApp } from '../src/http/app.ts'
import { registerOrders } from '../src/http/order-routes.ts'

const secret = 'tracking secret for local tests'
const origin = 'https://orders.example'
const context = {
  store: { isOpen: true, locationUrl: 'https://example.com', whatsappPhone: '+51900000000', menuText: '', menuImageUrl: null },
  menu: { isOpen: true, products: [{
    id: 'chaufa', name: 'Chaufa', category: 'Carta', description: null,
    presentations: [{ id: 'personal', label: null, priceCents: 1600 }], sauces: [],
  }] },
}

function setup() {
  const orders = new Map<string, NewOrder & OrderStatusView>()
  const findById = (id: string) => [...orders.values()].find(order => order.order_id === id)
  function publicView({ order_id, status, mode, created_at, updated_at }: OrderStatusView): OrderStatusView {
    return { order_id, status, mode, created_at, updated_at }
  }
  const repository: OrderRepository = {
    async findRequest(requestHash) { return orders.get(requestHash) ?? null },
    async insert(order) {
      const existing = orders.get(order.requestHash)
      if (existing) return existing
      const record = {
        ...order, order_id: randomUUID(), status: 'RECIBIDO' as const, created_at: new Date(), updated_at: new Date(),
      }
      orders.set(order.requestHash, record)
      return record
    },
    async getPublic(id, trackingHash) {
      const order = findById(id)
      return order?.trackingHash === trackingHash ? publicView(order) : null
    },
    async list() { return [] },
    async getState(id) {
      return findById(id) ?? null
    },
    async updateStatus(id, previous, next) {
      const order = findById(id)
      if (!order || order.status !== previous) return null
      order.status = next
      return publicView(order)
    },
  }
  const app = buildApp({ menuRepository: { getMenu: async () => context.menu } })
  const authenticateJWT = async (req: FastifyRequest, reply: FastifyReply) => {
    if (req.headers.authorization !== 'Bearer admin-test') {
      return reply.code(401).send({ code: 'ADMIN_SESSION_REQUIRED' })
    }
    req.identity = { id: randomUUID(), role: 'ADMIN', permissions: ['orders:read_all', 'orders:update_status'], exp: 1 }
  }
  app.register(async routes => registerOrders(routes, {
    repository, events: new EventEmitter(), authenticateJWT, origin, trackingSecret: secret,
    pickup: { getContext: async () => context, transfer: { phone: '+51900000000', holder: null } },
  }), { prefix: '/api' })
  return { app, orders }
}

function input(mode: OrderMode, paymentMethod: PaymentMethod = 'yape'): OrderInput {
  return {
    mode, paymentMethod, request_id: randomUUID(), customer: 'Alex', address: 'Calle 1', notes: 'Tocar el timbre',
    items: [{ productId: 'chaufa', presentationId: 'personal', quantity: 2, expectedPriceCents: 1600, sauces: [] }],
  }
}

function create(app: FastifyInstance, payload: OrderInput) {
  return app.inject({ method: 'POST', url: '/api/orders', payload })
}

test('delivery requires an address and advance payment', async t => {
  const { app } = setup()
  t.after(() => app.close())
  for (const payload of [{ ...input('delivery'), address: ' ' }, input('delivery', 'in_store')]) {
    const response = await create(app, payload)
    assert.equal(response.statusCode, 400)
    assert.equal(response.json().code, 'INVALID_REQUEST')
  }
})

test('orders are idempotent and return a 16-character HMAC token and WhatsApp message', async t => {
  const { app } = setup()
  t.after(() => app.close())
  for (const mode of ['pickup', 'delivery'] as const) {
    const payload = input(mode)
    const response = await create(app, payload)
    assert.equal(response.statusCode, 201)
    const order = response.json()
    assert.match(order.tracking_token, /^[A-Za-z0-9_-]{16}$/)
    assert.equal(order.tracking_token, createHmac('sha256', secret).update(payload.request_id)
      .digest().subarray(0, 12).toString('base64url'))
    assert.match(order.message, /Cliente: Alex/)
    assert.match(order.message, /Indicaciones: Tocar el timbre/)
    assert.match(order.message, /Total: S\/ 32\.00\nPago: Yape/)
    assert.match(order.message, /2 × Chaufa/)
    if (mode === 'delivery') assert.match(order.message, /para delivery:\n[\s\S]*Dirección: Calle 1/)
    else assert.match(order.message, /para recojo:/)
    assert.deepEqual((await create(app, payload)).json(), order)
    const conflict = await create(app, { ...payload, customer: 'Otra persona' })
    assert.equal(conflict.statusCode, 409)
    assert.equal(conflict.json().code, 'REQUEST_CONFLICT')
    const url = '/api/orders/' + order.order_id
    assert.equal((await app.inject({ url, headers: { 'x-tracking-token': order.tracking_token } })).statusCode, 200)
    assert.equal((await app.inject({ url, headers: { 'x-tracking-token': 'invalid' } })).statusCode, 404)
  }
})

test('concurrent retries with the same payload return the same order', async t => {
  const { app, orders } = setup()
  t.after(() => app.close())
  const payload = input('pickup')
  const [first, second] = await Promise.all([create(app, payload), create(app, payload)])
  assert.equal(first.statusCode, 201)
  assert.equal(second.statusCode, 201)
  assert.deepEqual(second.json(), first.json())
  assert.equal(orders.size, 1)
})

test('an existing order keeps its tracking code when the original request is retried', async t => {
  const { app, orders } = setup()
  t.after(() => app.close())
  const payload = input('pickup')
  const first = (await create(app, payload)).json()
  const oldToken = createHash('sha256').update('tracking:' + payload.request_id)
    .digest().subarray(0, 12).toString('base64url')
  orders.values().next().value!.trackingHash = createHash('sha256').update(oldToken).digest('hex')
  const retry = (await create(app, payload)).json()
  assert.equal(retry.order_id, first.order_id)
  assert.equal(retry.tracking_token, oldToken)
})

test('order status requires an admin, the configured Origin and mode-specific transitions', async t => {
  const { app } = setup()
  t.after(() => app.close())
  for (const mode of ['pickup', 'delivery'] as const) {
    const { order_id } = (await create(app, input(mode))).json()
    const advance = (status: OrderStatus, headers: Record<string, string> = { origin, authorization: 'Bearer admin-test' }) => app.inject({
      method: 'PATCH', url: '/api/admin/orders/' + order_id + '/status', headers, payload: { status },
    })
    assert.equal((await advance('EN_PREPARACION', { origin })).statusCode, 401)
    assert.equal((await advance('EN_PREPARACION', { authorization: 'Bearer admin-test' })).json().code, 'ORIGIN_FORBIDDEN')
    assert.equal((await advance('ENTREGADO')).json().code, 'INVALID_TRANSITION')
    assert.equal((await advance('EN_PREPARACION')).statusCode, 200)
    const [valid, invalid]: [OrderStatus, OrderStatus] = mode === 'pickup' ? ['LISTO_PARA_RECOGER', 'EN_CAMINO'] : ['EN_CAMINO', 'LISTO_PARA_RECOGER']
    assert.equal((await advance(invalid)).json().code, 'INVALID_TRANSITION')
    assert.equal((await advance(valid)).statusCode, 200)
    assert.equal((await advance('ENTREGADO')).statusCode, 200)
  }
})
