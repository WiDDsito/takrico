import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRateLimiter } from '../src/http/rate-limit.ts'

test('rate-limit windows expire per key and active keys respect the memory cap', () => {
  let time = 0
  const limit = createRateLimiter({ limit: 2, windowMs: 60_000, maxEntries: 2, now: () => time })
  assert.ok(limit.take('a'))
  assert.ok(limit.take('a'))
  assert.ok(!limit.take('a'))
  time = 35_000
  assert.ok(limit.take('b'))
  assert.ok(limit.take('b'))
  assert.ok(!limit.take('c'))

  time = 60_000
  assert.ok(limit.take('c'))
  assert.ok(!limit.take('b'))
  time = 95_000
  assert.ok(limit.take('b'))
  limit.reset('b')
  assert.ok(limit.take('d'))
})
