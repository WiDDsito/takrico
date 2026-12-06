import assert from 'node:assert/strict'
import { createHash, createHmac, randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { NewOrder, OrderRepository } from '../src/application/order-repository.ts'
import type { OrderInput } from '../src/application/create-order.ts'
import { summarizeSales } from '../src/application/get-sales.ts'
import type { PaymentMethod } from '../src/application/prepare-pickup.ts'
import { generateShortCode } from '../src/domain/order.ts'
import type { OrderMode, OrderStatus, OrderStatusView } from '../src/domain/order.ts'
import { buildApp } from '../src/http/app.ts'
import { registerOrders } from '../src/http/order-routes.ts'

const shortCodePattern = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/

const secret = 'tracking secret for local tests'
const origin = 'https://orders.example'
const context = {
  store: { isOpen: true, locationUrl: 'https://example.com', whatsappPhone: '+51900000000', menuText: '', menuImageUrl: null },
  menu: { isOpen: true, products: [{
    id: 'chaufa', name: 'Chaufa', category: 'Carta', description: null,
    presentations: [{ id: 'personal', label: null, priceCents: 1600 }], sauces: ['Ají', 'Tártara'],
  }, {
    id: 'queso', name: 'Queso', category: 'Adicionales', description: null,
    presentations: [{ id: 'extra', label: null, priceCents: 200 }], sauces: [],
  }] },
}

function setup(pickupContext = context) {
  const orders = new Map<string, NewOrder & OrderStatusView & { short_code: string | null }>()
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
        ...order, order_id: randomUUID(), short_code: generateShortCode(), status: 'RECIBIDO' as const,
        created_at: new Date(), updated_at: new Date(),
      }
      orders.set(order.requestHash, record)
      return record
    },
    async getPublic(id, trackingHash) {
      const order = findById(id)
      return order?.trackingHash === trackingHash ? publicView(order) : null
    },
    async getPublicByShortCode(shortCode) {
      const order = [...orders.values()].find(order => order.short_code === shortCode)
      return order ? { ...publicView(order), short_code: order.short_code } : null
    },
    async list({ status, mode }, limit, offset) {
      const records = [...orders.values()].filter(order =>
        (!mode || order.mode === mode) &&
        (!status || (status === 'active' ? order.status !== 'ENTREGADO' : order.status === status)))
      return (status === 'active' ? records : records.reverse()).slice(offset, offset + limit)
        .map(order => ({ ...order, total_cents: order.totalCents }))
    },
    async getSales(period) {
      // Test orders are created in the current period.
      const rows = [...orders.values()].reverse().filter(order => order.status === 'ENTREGADO').map(order => ({
        order_id: order.order_id, short_code: order.short_code, customer: order.customer, mode: order.mode,
        total_cents: order.totalCents, created_at: order.created_at, summary: order.details.message, bucket: '00:00',
      }))
      return summarizeSales(period, rows)
    },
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
  const pickup = { getContext: async () => pickupContext, transfer: { phone: '+51900000000', holder: null } }
  const app = buildApp({ menuRepository: { getMenu: async () => pickupContext.menu }, pickup })
  const authenticateJWT = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!['Bearer admin-test', 'Bearer read-test'].includes(req.headers.authorization ?? '')) {
      return reply.code(401).send({ code: 'ADMIN_SESSION_REQUIRED' })
    }
    req.identity = { id: randomUUID(), role: 'ADMIN', permissions: req.headers.authorization === 'Bearer admin-test'
      ? ['orders:read_all', 'orders:update_status'] : ['orders:read_all'], exp: 1 }
  }
  app.register(async routes => registerOrders(routes, {
    repository, events: new EventEmitter(), authenticateJWT, origin, trackingSecret: secret,
    pickup,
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
    assert.match(order.short_code, shortCodePattern)
    assert.match(order.tracking_token, /^[A-Za-z0-9_-]{16}$/)
    assert.equal(order.tracking_token, createHmac('sha256', secret).update(payload.request_id)
      .digest().subarray(0, 12).toString('base64url'))
    assert.match(order.message, /\*Cliente:\* Alex/)
    assert.match(order.message, /\*Indicaciones:\* Tocar el timbre/)
    assert.match(order.message, /\*Total:\* S\/ 32\.00\n\*Pago:\* Yape/)
    assert.match(order.message, /2 × Chaufa/)
    if (mode === 'delivery') assert.match(order.message, /para: \*Delivery\*\n[\s\S]*\*Dirección:\* Calle 1/)
    else assert.match(order.message, /para: \*Recojo\*/)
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
  const existing = orders.values().next().value!
  existing.trackingHash = createHash('sha256').update(oldToken).digest('hex')
  existing.short_code = null
  const retry = (await create(app, payload)).json()
  assert.equal(retry.order_id, first.order_id)
  assert.equal(retry.tracking_token, oldToken)
  assert.equal(retry.short_code, null)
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

test('short tracking normalizes the code and returns only public fields', async t => {
  const { app } = setup()
  t.after(() => app.close())
  const order = (await create(app, input('pickup'))).json()
  assert.match(order.short_code, shortCodePattern)
  for (const code of [order.short_code, 'tkr-' + order.short_code.toLowerCase()]) {
    const response = await app.inject({ url: '/api/orders/track/' + code })
    assert.equal(response.statusCode, 200)
    const view = response.json()
    assert.equal(view.order_id, order.order_id)
    assert.equal(view.short_code, order.short_code)
    assert.deepEqual(Object.keys(view).sort(), ['created_at', 'mode', 'order_id', 'short_code', 'status', 'updated_at'])
  }
  const invalid = await app.inject({ url: '/api/orders/track/000000/events' })
  assert.equal(invalid.statusCode, 404)
})

test('short tracking shares a per-IP limit across snapshots and streams', async t => {
  const { app } = setup()
  t.after(() => app.close())
  const path = '/api/orders/track/000000'
  for (let attempt = 0; attempt < 30; attempt++) {
    const response = await app.inject({ url: attempt % 2 ? path : path + '/events' })
    assert.equal(response.statusCode, 404)
  }
  const limited = await app.inject({ url: path })
  assert.equal(limited.statusCode, 429)
  assert.deepEqual(limited.json(), { code: 'TOO_MANY_REQUESTS' })
  assert.equal((await app.inject({ url: path, remoteAddress: '192.0.2.10' })).statusCode, 404)
})

test('manual orders require mutation permission and valid details', async t => {
  const { app, orders } = setup()
  t.after(() => app.close())
  const payload = { mode: 'pickup', customer: '  Alex  ', summary: '  2 chaufa  ', total_cents: 1650 }
  const submit = (headers: Record<string, string>, body: Record<string, unknown> = payload) =>
    app.inject({ method: 'POST', url: '/api/admin/orders/manual', headers, payload: body })
  const auth = { origin, authorization: 'Bearer admin-test' }
  assert.equal((await submit({ origin })).statusCode, 401)
  assert.equal((await submit({ authorization: auth.authorization })).statusCode, 403)
  assert.equal((await submit({ origin, authorization: 'Bearer read-test' })).statusCode, 403)
  for (const invalid of [{ customer: ' ' }, { summary: ' ' }, { mode: 'delivery', address: ' ' },
    { total_cents: undefined }, { total_cents: -1 }, { total_cents: 3.5 }]) {
    assert.equal((await submit(auth, { ...payload, ...invalid })).statusCode, 400)
  }
  assert.equal(orders.size, 0)

  const response = await submit(auth)
  assert.equal(response.statusCode, 201)
  const record = orders.values().next().value!
  assert.match(response.json().short_code, shortCodePattern)
  assert.deepEqual(response.json(), { order_id: record.order_id, short_code: record.short_code })
  assert.equal(record.status, 'RECIBIDO')
  assert.equal(record.customer, 'Alex')
  assert.equal(record.details.message, '2 chaufa')
  assert.equal(record.totalCents, 1650)
})

test('personalized lines quote per-unit add-ons and format the kitchen message', async t => {
  const { app } = setup()
  t.after(() => app.close())
  const payload = input('pickup')
  const base = payload.items[0]!
  const addon = { productId: 'queso', presentationId: 'extra', expectedPriceCents: 200 }
  payload.items = [
    { ...base, sauces: ['Ají'], addons: [addon], note: '  sin cebolla  ' },
    { ...base, quantity: 1, sauces: ['Tártara'], note: 'con papas' },
  ]
  const quote = await app.inject({ method: 'POST', url: '/api/pickup/prepare',
    payload: { paymentMethod: payload.paymentMethod, items: payload.items } })
  assert.equal(quote.statusCode, 200)
  assert.equal(quote.json().totalCents, 5200)
  const result = await create(app, payload)
  assert.equal(result.statusCode, 201)
  const { message } = result.json()
  assert.match(message, /\*1\.\* 2 × Chaufa — S\/ 36\.00\n   • Cremas: Ají\n   • Adicionales: Queso \(\+S\/ 2\.00\)\n   • Nota: sin cebolla/)
  assert.match(message, /\*2\.\* 1 × Chaufa — S\/ 16\.00\n   • Cremas: Tártara\n   • Nota: con papas/)
  assert.match(message, /\*Total:\* S\/ 52\.00/)
  const changed = (change: Partial<typeof base>) => [ { ...payload.items[0]!, ...change }, payload.items[1]! ]
  assert.equal((await create(app, { ...payload, items: changed({ note: 'otra nota' }) })).statusCode, 409)
  assert.equal((await create(app, { ...payload, items: changed({ addons: [] }) })).statusCode, 409)
  const stale = await create(app, { ...payload, request_id: randomUUID(),
    items: changed({ addons: [{ ...addon, expectedPriceCents: 100 }] }) })
  assert.equal(stale.statusCode, 409)
  assert.equal(stale.json().code, 'MENU_CHANGED')
})

test('the active queue lists pending orders in arrival order and keeps delivered orders in history', async t => {
  const { app } = setup()
  t.after(() => app.close())
  const headers = { origin, authorization: 'Bearer admin-test' }
  const ids = []
  for (let index = 0; index < 3; index++) {
    ids.push((await create(app, input('pickup'))).json().order_id)
  }
  const list = async (query = '') => {
    const response = await app.inject({ url: '/api/admin/orders' + query, headers })
    assert.equal(response.statusCode, 200)
    return response.json().orders.map((order: OrderStatusView) => order.order_id)
  }
  assert.deepEqual(await list('?status=active&mode=pickup'), ids)
  for (const status of ['EN_PREPARACION', 'LISTO_PARA_RECOGER', 'ENTREGADO']) {
    const response = await app.inject({ method: 'PATCH', url: '/api/admin/orders/' + ids[0] + '/status',
      headers, payload: { status } })
    assert.equal(response.statusCode, 200)
  }
  assert.deepEqual(await list('?status=active'), ids.slice(1))
  assert.deepEqual(await list('?status=ENTREGADO'), ids.slice(0, 1))
  assert.deepEqual(await list(), [...ids].reverse())
})

test('sales requires an admin session and reports only delivered orders', async t => {
  const { app } = setup()
  t.after(() => app.close())
  const url = '/api/admin/orders/sales'
  assert.equal((await app.inject({ url: url + '?period=day' })).statusCode, 401)
  const headers = { origin, authorization: 'Bearer admin-test' }
  assert.equal((await app.inject({ url: url + '?period=quarter', headers })).statusCode, 400)

  async function manual(customer: string, total_cents: number, mode: OrderMode) {
    const response = await app.inject({
      method: 'POST', url: '/api/admin/orders/manual', headers,
      payload: { mode, customer, address: 'Calle 1', summary: 'Ají y limón', total_cents },
    })
    assert.equal(response.statusCode, 201)
    return response.json()
  }
  const advance = (id: string, status: OrderStatus) => app.inject({
    method: 'PATCH', url: '/api/admin/orders/' + id + '/status', headers, payload: { status },
  })

  const pickup = await manual('Ana', 1299, 'pickup')
  const delivery = await manual('Ángel', 1700, 'delivery')
  const preparing = await manual('En preparación', 900, 'pickup')
  await manual('Recibido', 800, 'delivery')
  assert.equal((await advance(preparing.order_id, 'EN_PREPARACION')).statusCode, 200)
  for (const [order, middle] of [[pickup, 'LISTO_PARA_RECOGER'], [delivery, 'EN_CAMINO']] as const) {
    for (const status of ['EN_PREPARACION', middle, 'ENTREGADO'] as const) {
      assert.equal((await advance(order.order_id, status)).statusCode, 200)
    }
  }
  const response = await app.inject({ url, headers: { authorization: 'Bearer read-test' } })
  assert.equal(response.statusCode, 200)
  assert.equal(response.headers['cache-control'], 'no-store')
  const { period, total_cents, orders_count, avg_ticket_cents, pickup_cents, delivery_cents, orders } = response.json()
  assert.deepEqual({ period, total_cents, orders_count, avg_ticket_cents, pickup_cents, delivery_cents },
    { period: 'day', total_cents: 2999, orders_count: 2, avg_ticket_cents: 1500, pickup_cents: 1299, delivery_cents: 1700 })
  assert.deepEqual(new Set(orders.map((order: OrderStatusView) => order.order_id)), new Set([pickup.order_id, delivery.order_id]))
  assert.ok(orders.every((order: { summary: string }) => order.summary === 'Ají y limón'))
})

test('orders and quotes reject saved add-ons after a product moves to a category without extras', async t => {
  const categories = ['Menú Oriental', 'Alitas', 'Bebidas', 'Adicionales']
  const products = categories.map((category, index) => ({
    ...context.menu.products[0]!, id: 'restricted-' + index, category,
  }))
  const { app, orders } = setup({ ...context, menu: { ...context.menu, products: [...context.menu.products, ...products] } })
  t.after(() => app.close())

  for (const product of products) {
    const payload = input('pickup')
    const item = { ...payload.items[0]!, productId: product.id }
    payload.items = [{
      ...item, addons: [{ productId: 'queso', presentationId: 'extra', expectedPriceCents: 200 }],
    }]
    const quote = await app.inject({
      method: 'POST', url: '/api/pickup/prepare',
      payload: { paymentMethod: payload.paymentMethod, items: payload.items },
    })
    assert.equal(quote.statusCode, 409, product.category)
    assert.equal(quote.json().code, 'MENU_CHANGED')
    const rejected = await create(app, payload)
    assert.equal(rejected.statusCode, 409, product.category)
    assert.equal(rejected.json().code, 'MENU_CHANGED')
  }
  assert.equal(orders.size, 0)

  const corrected = input('pickup')
  corrected.items = [{ ...corrected.items[0]!, productId: products[0]!.id }]
  const accepted = await create(app, corrected)
  assert.equal(accepted.statusCode, 201)
  assert.equal(orders.size, 1)
})

test('one-line pickup orders include the greeting and one total in the WhatsApp message', async t => {
  const { app } = setup()
  t.after(() => app.close())
  const payload = input('pickup', 'in_store')
  payload.notes = ''
  payload.items = [{ ...payload.items[0]!, quantity: 1, note: 'Con crema de ají' }]
  const response = await create(app, payload)
  assert.equal(response.statusCode, 201)
  assert.equal(response.json().message, [
    '¡Hola! 👋',
    'Este es mi pedido para: *Recojo*',
    '',
    '*Cliente:* Alex',
    '',
    '1 × Chaufa',
    '• Nota: Con crema de ají',
    '',
    '*Total:* S/ 16.00',
    '*Pago:* Al recoger',
  ].join('\n'))
})
