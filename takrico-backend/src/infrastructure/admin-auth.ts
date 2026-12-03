import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { sessionTtlSeconds } from '../application/admin-session.ts'
import type { AdminAuthentication, SessionRepository } from '../application/admin-session.ts'

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error)
      else resolve(key)
    })
  })
}
const validHash = /^[a-f0-9]{32}:[a-f0-9]{128}$/
const validToken = /^[a-f0-9]{64}$/

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  return salt + ':' + (await derive(password, salt)).toString('hex')
}

export function createAdminAuth(
  sessions: SessionRepository,
  username: string,
  passwordHash: string,
): AdminAuthentication {
  if (!username || username.length > 100 || !validHash.test(passwordHash)) {
    throw new Error('Configure ADMIN_USERNAME and a valid ADMIN_PASSWORD_HASH')
  }

  const salt = passwordHash.slice(0, 32)
  const expected = Buffer.from(passwordHash.slice(33), 'hex')

  // Binding the token to the configured credentials revokes existing sessions after rotation.
  const hashToken = (token: string) =>
    createHash('sha256').update(JSON.stringify([username, passwordHash, token])).digest('hex')

  return {
    async login(inputUsername, password) {
      const actual = await derive(password, salt)
      if (!timingSafeEqual(actual, expected) || inputUsername !== username) return null

      const token = randomBytes(32).toString('hex')
      await sessions.save(hashToken(token), new Date(Date.now() + sessionTtlSeconds * 1000))
      return token
    },
    async isActive(token) {
      return validToken.test(token) && sessions.isActive(hashToken(token))
    },
    async logout(token) {
      if (validToken.test(token)) await sessions.revoke(hashToken(token))
    },
  }
}
