import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildApp } from '../src/http/app.ts'
import type { AdminProduct, StoreProfile } from '../src/domain/menu.ts'

const origin = 'https://takrico.example'
const product: AdminProduct = {
  id: 'chaufa', name: 'Chaufa de pollo', category: 'Extras', description: null,
  imageUrl: null, isAvailable: true, sauces: ['Ketchup'],
  presentations: [{ id: 'personal', label: 'Personal', priceCents: 1600 }],
}

const photoId = '0d7a535a-bd2e-4946-a063-12982fa487d2'

function setup() {
  let active = false
  let profile: StoreProfile = {
    isOpen: true, locationUrl: 'https://share.google/kPSuuijWTMnOsKsER',
    whatsappPhone: '+51991540729', menuText: '', menuImageUrl: null,
  }
  const store = {
    getStore: async () => profile,
    updateStore: async (value: StoreProfile) => { profile = value },
    listProducts: async () => [product],
    saveProduct: async () => {},
  }
  const getMenu = async () => ({ isOpen: profile.isOpen, products: [product] })
  let savedPhoto: Buffer | null = null
  const media = {
    normalize: async (bytes: Buffer) => Buffer.isBuffer(bytes) && bytes[0] === 1 ? bytes : null,
    save: async (bytes: Buffer) => { savedPhoto = bytes; return photoId },
    get: async (id: string) => id === photoId ? savedPhoto : null,
  }

  return buildApp({
    menuRepository: { getMenu }, store, media,
    pickup: {
      getContext: async () => ({ store: profile, menu: await getMenu() }),
      transfer: { phone: '+51991540729', holder: null },
    },
    admin: {
      store, origin, secureCookie: true, media,
      auth: {
        async login(username, password) {
          if (username !== 'owner' || password !== 'test password') return null
          active = true
          return 'test-session'
        },
        async isActive(token) { return active && token === 'test-session' },
        async logout() { active = false },
      },
    },
  })
}

test('admin reads and writes require a session, including after logout', async (t) => {
  const app = setup()
  t.after(() => app.close())
  assert.equal((await app.inject('/api/admin/products')).statusCode, 401)
  const payload = { ...await app.inject('/api/store').then((r) => r.json()), isOpen: false }
  assert.equal((await app.inject({ method: 'PUT', url: '/api/admin/store', headers: { origin }, payload })).statusCode, 401)

  const login = await app.inject({
    method: 'POST', url: '/api/admin/session', headers: { origin },
    payload: { username: 'owner', password: 'test password' },
  })
  assert.equal(login.statusCode, 204)
  const cookie = String(login.headers['set-cookie'])
  assert.match(cookie, /__Host-takrico_admin=test-session; Path=\/; HttpOnly; SameSite=Strict; Max-Age=28800; Secure/)
  const headers = { origin, cookie: cookie.split(';')[0]! }

  assert.equal((await app.inject({
    method: 'PUT', url: '/api/admin/store', headers: { ...headers, origin: 'https://other.example' }, payload,
  })).statusCode, 403)
  assert.equal((await app.inject({ method: 'PUT', url: '/api/admin/store', headers, payload })).statusCode, 204)
  assert.equal((await app.inject('/api/store')).json().isOpen, false)
  assert.equal((await app.inject({ method: 'DELETE', url: '/api/admin/session', headers })).statusCode, 204)
  assert.equal((await app.inject({ url: '/api/admin/products', headers })).statusCode, 401)
})

test('login limits unsuccessful attempts', async (t) => {
  const app = setup()
  t.after(() => app.close())
  for (let attempt = 0; attempt < 11; attempt++) {
    const response = await app.inject({
      method: 'POST', url: '/api/admin/session', headers: { origin },
      payload: { username: 'owner', password: 'incorrect' },
    })
    assert.equal(response.statusCode, attempt < 10 ? 401 : 429)
  }
})

test('pickup verifies current prices, allowed sauces, and the open state', async (t) => {
  const app = setup()
  t.after(() => app.close())
  const item = {
    productId: 'chaufa', presentationId: 'personal',
    expectedPriceCents: 1600, quantity: 2, sauces: ['Ketchup'],
  }
  const quote = (items: unknown[]) => app.inject({
    method: 'POST', url: '/api/pickup/prepare', payload: { paymentMethod: 'yape', items },
  })
  const ok = await quote([item])
  assert.equal(ok.statusCode, 200)
  const order = ok.json()
  assert.equal(order.totalCents, 3200)
  assert.equal(order.payment.phone, '+51991540729')
  const whatsapp = new URL(order.whatsappUrl)
  assert.equal(whatsapp.pathname, '/51991540729')
  assert.equal(whatsapp.searchParams.get('text'), order.message)
  assert.match(order.message, /Cremas: Ketchup/)
  assert.equal((await quote([{ ...item, expectedPriceCents: 1000 }])).json().code, 'MENU_CHANGED')
  assert.equal((await quote([{ ...item, sauces: ['Sin registrar'] }])).json().code, 'MENU_CHANGED')
  assert.equal((await quote([{ ...item, quantity: 0 }])).statusCode, 400)

  const login = await app.inject({
    method: 'POST', url: '/api/admin/session', headers: { origin },
    payload: { username: 'owner', password: 'test password' },
  })
  await app.inject({
    method: 'PUT', url: '/api/admin/store',
    headers: { origin, cookie: String(login.headers['set-cookie']).split(';')[0]! },
    payload: { ...await app.inject('/api/store').then((r) => r.json()), isOpen: false },
  })
  assert.equal((await quote([item])).json().code, 'STORE_CLOSED')
})

test('photo uploads require admin and expose the normalized image under its URL', async (t) => {
  const app = setup()
  t.after(() => app.close())
  const upload = (payload: Buffer, cookie = '') => app.inject({
    method: 'POST', url: '/api/admin/media', headers: { origin, cookie, 'content-type': 'image/jpeg' },
    payload,
  })
  assert.equal((await upload(Buffer.from([1, 2]))).statusCode, 401)
  const login = await app.inject({
    method: 'POST', url: '/api/admin/session', headers: { origin },
    payload: { username: 'owner', password: 'test password' },
  })
  const cookie = String(login.headers['set-cookie']).split(';')[0]!
  assert.equal((await upload(Buffer.from([0, 2]), cookie)).statusCode, 415)
  const reply = await upload(Buffer.from([1, 2]), cookie)
  assert.equal(reply.statusCode, 201)
  const { imageUrl } = reply.json()
  const image = await app.inject(imageUrl)
  assert.equal(image.statusCode, 200)
  assert.equal(image.headers['content-type'], 'image/webp')
  assert.deepEqual(image.rawPayload, Buffer.from([1, 2]))
})
