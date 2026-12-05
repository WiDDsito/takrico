import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import sharp from 'sharp'
import type { Pool } from 'pg'
import type { StoreUpdate } from '../src/application/manage-store.ts'
import type { OrderRepository } from '../src/application/order-repository.ts'
import type { AdminProduct, StoreProfile } from '../src/domain/menu.ts'
import { buildApp } from '../src/http/app.ts'
import { registerBackendRoutes } from '../src/http/backend-routes.ts'
import { postgresMenuMedia } from '../src/infrastructure/postgres-menu-media.ts'
import { MemoryIam } from '../test-fixtures/memory-iam.ts'

const httpsOrigin = 'https://takrico.example'
const username = 'owner'
const password = 'Local-Test-Password12'
const setupCode = 'setup-only-for-this-test'
const product: AdminProduct = {
  id: 'chaufa', name: 'Chaufa de pollo', category: 'Extras', description: null,
  imageUrl: null, isAvailable: true, sauces: ['Ketchup'],
  presentations: [{ id: 'personal', label: 'Personal', priceCents: 1600 }],
}
const photoId = '0d7a535a-bd2e-4946-a063-12982fa487d2'

function setup(origin = httpsOrigin, trustProxy: false | string = false) {
  let profile: StoreProfile = {
    isOpen: true, locationUrl: 'https://example.com/local',
    whatsappPhone: '+51900000000', menuText: '', menuImageUrl: null,
  }
  let savedProduct: AdminProduct | undefined
  const store = {
    getStore: async () => profile,
    updateStore: async (update: StoreUpdate) => {
      assert.ok(!Object.hasOwn(update, 'isOpen'))
      profile = { ...profile, ...update }
    },
    listProducts: async () => [product],
    saveProduct: async (saved: AdminProduct) => { savedProduct = saved },
  }
  const getMenu = async () => ({ isOpen: profile.isOpen, products: [product] })
  let savedPhoto: Buffer | null = null
  let checksum: string | undefined
  let conflictLookups = 0
  const media = postgresMenuMedia({
    async query(sql: string, [value, bytes]: [string, Buffer?]) {
      if (sql.includes('INSERT INTO')) {
        assert.match(sql, /ON CONFLICT \(checksum\) DO NOTHING/)
        if (checksum === value) return { rows: [] }
        checksum = value
        savedPhoto = bytes!
        return { rows: [{ id: photoId }] }
      }
      if (sql.includes('SELECT id FROM menu_media')) {
        conflictLookups++
        return { rows: value === checksum ? [{ id: photoId }] : [] }
      }
      return { rows: value === photoId ? [{ image: savedPhoto }] : [] }
    },
  } as unknown as Pool)

  const iamRepository = new MemoryIam()
  const mails: Array<{ username: string; token: string }> = []
  const pickup = {
    getContext: async () => ({ store: profile, menu: await getMenu() }),
    transfer: { phone: '+51900000000', holder: null },
  }
  const app = buildApp({ menuRepository: { getMenu }, store, media, pickup, trustProxy })
  registerBackendRoutes(app, {
    iamRepository, orderRepository: {} as OrderRepository, origin, store, media, pickup, setupCode,
    secureCookie: origin.startsWith('https:'), jwtSecret: 'test fixtures for local Takrico IAM only',
    trackingSecret: 'test fixtures for local Takrico orders only', events: new EventEmitter(),
    mailer: { send(username, token) { mails.push({ username, token }) } },
  })
  const boot = (code = setupCode) => app.inject({
    method: 'POST', url: '/api/iam/setup', headers: { origin }, payload: { username, password, code },
  })
  const login = (user = username, pass = password, path = '/api/iam/login') => app.inject({
    method: 'POST', url: path, headers: { origin }, payload: { username: user, password: pass },
  })
  return {
    app, boot, login, iamRepository, mails, setClosed: () => { profile.isOpen = false },
    savedProduct: () => savedProduct, conflictLookups: () => conflictLookups,
  }
}

type Injection = Awaited<ReturnType<ReturnType<typeof setup>['login']>>
const cookie = (response: Injection) => String(response.headers['set-cookie']).split(';')[0]!
const bearer = (response: Injection) => 'Bearer ' + response.json().accessToken

test('setup requires a code, creates the first named admin, and closes', async t => {
  const { app, boot, iamRepository } = setup()
  t.after(() => app.close())
  assert.deepEqual((await app.inject('/api/iam/setup-status')).json(), { requiresSetup: true })
  const invalid = await boot('incorrect')
  assert.equal(invalid.statusCode, 403)
  assert.equal(invalid.json().code, 'INVALID_CODE')
  assert.equal((await boot()).statusCode, 201)
  assert.deepEqual((await app.inject('/api/iam/setup-status')).json(), { requiresSetup: false })
  assert.equal(iamRepository.users.get(username)?.name, username)
  const closed = await boot()
  assert.equal(closed.statusCode, 403)
  assert.equal(closed.json().code, 'SETUP_CLOSED')
})

for (const origin of [httpsOrigin, 'http://takrico.local:5173']) {
  test('JWT access, refresh rotation and logout over ' + new URL(origin).protocol, async t => {
    const { app, boot, login } = setup(origin)
    t.after(() => app.close())
    await boot()
    assert.equal((await app.inject('/api/admin/session')).statusCode, 401)
    const initial = await login()
    assert.equal(initial.statusCode, 200)
    assert.equal(initial.json().role, 'ADMIN')
    const raw = String(initial.headers['set-cookie'])
    assert.match(raw, /HttpOnly; (?:Secure; )?SameSite=Strict/)
    if (origin.startsWith('https:')) assert.match(raw, /^__Secure-takrico_refresh=.*; Secure;/)
    else {
      assert.match(raw, /^takrico_refresh=/)
      assert.doesNotMatch(raw, /; Secure/)
    }

    const check = (authorization: string) => app.inject({ url: '/api/admin/session', headers: { authorization } })
    const action = (url: string, session: string) => app.inject({ method: 'POST', url, headers: { origin, cookie: session } })
    assert.deepEqual((await check(bearer(initial))).json(), { role: 'ADMIN' })
    const rotated = await action('/api/auth/refresh', cookie(initial))
    assert.equal(rotated.statusCode, 200)
    assert.notEqual(cookie(initial), cookie(rotated))
    assert.equal((await action('/api/auth/refresh', cookie(initial))).statusCode, 401)
    const logout = await action('/api/auth/logout', cookie(rotated))
    assert.equal(logout.statusCode, 204)
    assert.match(String(logout.headers['set-cookie']), /Max-Age=0/)
    assert.equal((await check(bearer(initial))).statusCode, 401)
    assert.equal((await check(bearer(rotated))).statusCode, 401)
  })
}

test('login aliases share one limit per client IP behind a trusted proxy', async t => {
  const { app, boot } = setup(httpsOrigin, '127.0.0.1')
  t.after(() => app.close())
  await boot()
  const attempt = (index: number, forwarded: string, remoteAddress = '127.0.0.1') => app.inject({
    method: 'POST', url: index % 2 ? '/api/auth/login' : '/api/iam/login',
    headers: { origin: httpsOrigin, 'x-forwarded-for': forwarded },
    remoteAddress, payload: { username, password: 'incorrect!' },
  })

  for (let index = 0; index < 10; index++) {
    assert.equal((await attempt(index, '192.0.2.11')).statusCode, 401)
  }
  const blocked = await attempt(10, '192.0.2.11')
  assert.equal(blocked.statusCode, 429)
  assert.equal(blocked.json().code, 'TOO_MANY_ATTEMPTS')
  assert.equal((await attempt(11, '192.0.2.12')).statusCode, 401)
  assert.equal((await attempt(12, '192.0.2.11', '192.0.2.13')).statusCode, 401)
})

test('invitation tokens honor email, revocation and one-time use; admins can also register directly', async t => {
  const { app, boot, login, iamRepository } = setup()
  t.after(() => app.close())
  await boot()
  const headers = { origin: httpsOrigin, authorization: bearer(await login()) }
  async function invite(email?: string) {
    const response = await app.inject({ method: 'POST', url: '/api/iam/invitations', headers, payload: email ? { email } : {} })
    assert.equal(response.statusCode, 201)
    return { ...response.json(), token: new URL(response.json().url).hash.slice(7) }
  }
  const validate = (token: string) => app.inject('/api/iam/invitations/validate/' + token)
  const register = (name: string, auth: Record<string, string>, pass = password, confirmPassword = pass) => app.inject({
    method: 'POST', url: '/api/iam/register', headers: { origin: httpsOrigin, ...auth },
    payload: { username: name, password: pass, confirmPassword },
  })

  const revoked = await invite()
  assert.equal((await validate(revoked.token)).statusCode, 200)
  assert.equal((await app.inject({ method: 'DELETE', url: '/api/iam/invitations/' + revoked.id, headers })).statusCode, 204)
  assert.equal((await validate(revoked.token)).json().code, 'INVALID_CODE')

  const specific = await invite('Admin@example.com')
  assert.deepEqual((await validate(specific.token)).json(), { email: 'admin@example.com' })
  const invitation = { 'x-invitation-token': specific.token }
  assert.equal((await register('otro@example.com', invitation)).statusCode, 403)
  assert.equal((await validate(specific.token)).statusCode, 200)
  assert.equal((await register('admin@example.com', invitation, password, 'different')).json().code, 'PASSWORD_MISMATCH')
  assert.equal((await register('admin@example.com', invitation, 'ñ'.repeat(36) + '1')).json().code, 'WEAK_PASSWORD')
  const created = await register('ADMIN@example.com', invitation)
  assert.equal(created.statusCode, 201)
  assert.match(cookie(created), /^__Secure-takrico_refresh=/)
  assert.equal((await app.inject({ url: '/api/admin/session', headers: { authorization: bearer(created) } })).statusCode, 200)
  assert.equal((await validate(specific.token)).statusCode, 400)
  assert.equal(iamRepository.users.get('admin@example.com')?.name, 'admin@example.com')

  assert.equal((await register('manager', headers)).statusCode, 201)
  assert.equal((await register('manager', headers)).json().code, 'USERNAME_TAKEN')
  const legacy = await invite()
  const accepted = await app.inject({
    method: 'POST', url: '/api/iam/invitations/accept', headers: { origin: httpsOrigin },
    payload: { token: legacy.token, username: 'accepted', password },
  })
  assert.equal(accepted.statusCode, 201)
  assert.deepEqual(accepted.json(), { created: true })
  assert.equal(accepted.headers['set-cookie'], undefined)

  const named = await app.inject({
    method: 'POST', url: '/api/auth/register-admin', headers, payload: { name: 'Ana López', username: 'ana', password },
  })
  assert.equal(named.statusCode, 201)
  assert.equal(named.json().name, 'Ana López')
  assert.equal(named.headers['set-cookie'], undefined)
  assert.equal((await app.inject({ url: '/api/iam/invitations', headers })).json().invitations.length, 3)
})

test('password recovery invalidates all sessions and all previously issued reset tokens', async t => {
  const { app, boot, login, mails } = setup()
  t.after(() => app.close())
  await boot()
  const first = await login()
  const second = await login()
  const post = (url: string, payload: object) => app.inject({
    method: 'POST', url: '/api/iam/' + url, headers: { origin: httpsOrigin }, payload,
  })
  assert.deepEqual((await post('forgot-password', { username: 'unknown' })).json(), { requested: true })
  assert.equal(mails.length, 0)
  await post('forgot-password', { username })
  await post('forgot-password', { username })
  const replacement = 'New-Local-Password12'
  const reset = (token: string, new_password = replacement) => post('reset-password', { token, new_password })
  assert.equal((await reset(mails[0]!.token, 'weak')).json().code, 'WEAK_PASSWORD')
  assert.equal((await reset(mails[0]!.token)).statusCode, 204)
  for (const { token } of mails) assert.equal((await reset(token)).json().code, 'INVALID_CODE')
  for (const session of [first, second]) {
    assert.equal((await app.inject({ url: '/api/admin/session', headers: { authorization: bearer(session) } })).statusCode, 401)
    assert.equal((await app.inject({
      method: 'POST', url: '/api/auth/refresh', headers: { origin: httpsOrigin, cookie: cookie(session) },
    })).statusCode, 401)
  }
  assert.equal((await login()).statusCode, 401)
  assert.equal((await login(username, replacement)).statusCode, 200)
})

test('management requires admin and matching Origin, accepts older store payloads and ignores isOpen', async t => {
  const { app, boot, login, savedProduct } = setup()
  t.after(() => app.close())
  await boot()
  const headers = { origin: httpsOrigin, authorization: bearer(await login()) }
  const { isOpen, ...profile } = (await app.inject('/api/store')).json()
  const store = (payload: object, auth = headers) => app.inject({
    method: 'PUT', url: '/api/admin/store', headers: auth, payload,
  })
  assert.equal((await store(profile, { origin: httpsOrigin, authorization: '' })).statusCode, 401)
  assert.equal((await store(profile, { ...headers, origin: 'https://elsewhere.example' })).json().code, 'ORIGIN_FORBIDDEN')
  assert.equal((await store({ ...profile, opensAt: '18:00', closesAt: '00:00', isOpen: false })).statusCode, 204)
  assert.equal((await store({ ...profile, menuText: 'Carta actualizada' })).statusCode, 204)
  assert.equal((await app.inject('/api/store')).json().isOpen, isOpen)
  assert.equal((await app.inject('/api/store')).json().opensAt, '18:00')
  const { id, ...productFields } = product
  const saved = await app.inject({ method: 'PUT', url: '/api/admin/products/' + id, headers, payload: productFields })
  assert.equal(saved.statusCode, 204)
  assert.deepEqual(savedProduct(), product)
})

test('pickup verifies current prices, allowed sauces and the open state', async t => {
  const { app, setClosed } = setup()
  t.after(() => app.close())
  const item = {
    productId: 'chaufa', presentationId: 'personal', expectedPriceCents: 1600, quantity: 2, sauces: ['Ketchup'],
  }
  const quote = (items: unknown[]) => app.inject({
    method: 'POST', url: '/api/pickup/prepare', payload: { paymentMethod: 'yape', items },
  })
  const ok = await quote([item])
  assert.equal(ok.statusCode, 200)
  const order = ok.json()
  assert.equal(order.totalCents, 3200)
  assert.equal(order.payment.phone, '+51900000000')
  assert.equal(new URL(order.whatsappUrl).searchParams.get('text'), order.message)
  assert.match(order.message, /Cremas: Ketchup/)
  assert.equal((await quote([{ ...item, expectedPriceCents: 1000 }])).json().code, 'MENU_CHANGED')
  assert.equal((await quote([{ ...item, sauces: ['Sin registrar'] }])).json().code, 'MENU_CHANGED')
  assert.equal((await quote([{ ...item, quantity: 0 }])).statusCode, 400)
  setClosed()
  assert.equal((await quote([item])).json().code, 'STORE_CLOSED')
})

test('admin media accepts real AVIF, deduplicates it and serves WebP', async t => {
  const { app, boot, login, conflictLookups } = setup()
  t.after(() => app.close())
  await boot()
  const avif = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#ff9900' } }).avif().toBuffer()
  const upload = (payload: Buffer, authorization = '') => app.inject({
    method: 'POST', url: '/api/admin/media',
    headers: { origin: httpsOrigin, authorization, 'content-type': 'image/avif' }, payload,
  })
  assert.equal((await upload(avif)).statusCode, 401)
  const authorization = bearer(await login())
  const invalid = await upload(Buffer.from('invalid'), authorization)
  assert.equal(invalid.statusCode, 415)
  assert.equal(invalid.json().code, 'INVALID_IMAGE')
  const response = await upload(avif, authorization)
  assert.equal(response.statusCode, 201)
  assert.deepEqual((await upload(avif, authorization)).json(), response.json())
  assert.equal(conflictLookups(), 1)
  const image = await app.inject(response.json().imageUrl)
  assert.equal(image.headers['content-type'], 'image/webp')
  assert.equal((await sharp(image.rawPayload).metadata()).format, 'webp')
})
