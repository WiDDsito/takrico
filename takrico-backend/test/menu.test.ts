import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildApp } from '../src/http/app.ts'
import type { MenuSnapshot } from '../src/domain/menu.ts'

const snapshot: MenuSnapshot = {
  isOpen: false,
  products: [{
    id: 'chaufa-pollo',
    category: 'Extras',
    name: 'Chaufa de pollo',
    description: null,
    presentations: [
      { id: 'personal', label: 'Personal', priceCents: 1600 },
      { id: 'familiar', label: 'Familiar', priceCents: 3000 },
    ],
    sauces: [],
  }],
}

test('GET /api/menu includes the menu and prices when the shop is closed', async (t) => {
  const app = buildApp({ menuRepository: { getMenu: async () => snapshot } })
  t.after(() => app.close())
  const response = await app.inject({ method: 'GET', url: '/api/menu' })
  assert.equal(response.statusCode, 200)
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.deepEqual(response.json(), { currency: 'PEN', ...snapshot })
})

test('GET /api/menu returns opened status and an empty menu', async (t) => {
  const app = buildApp({
    menuRepository: { getMenu: async () => ({ isOpen: true, products: [] }) },
  })
  t.after(() => app.close())
  const response = await app.inject({ method: 'GET', url: '/api/menu' })
  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json(), { currency: 'PEN', isOpen: true, products: [] })
})

test('GET /api/menu keeps database errors out of the response', async (t) => {
  const app = buildApp({
    menuRepository: { getMenu: async () => { throw new Error('internal DB details') } },
  })
  t.after(() => app.close())
  const response = await app.inject({ method: 'GET', url: '/api/menu' })
  assert.equal(response.statusCode, 503)
  assert.deepEqual(response.json(), { code: 'MENU_UNAVAILABLE' })
})
