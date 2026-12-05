import { randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { SignJWT, jwtVerify, errors } from 'jose'
import type { Identity } from '../domain/iam.ts'
import { digest } from './digest.ts'
import type { Credentials, IamStore } from './iam-repository.ts'

export const refreshMaxAge = 8 * 60 * 60

const jwtOptions = { issuer: 'takrico', audience: 'takrico-admin' }
let dummyHash: Promise<string> | undefined

export function createAdminSessions(store: IamStore, secret: string) {
  if (Buffer.byteLength(secret) < 32) throw new Error('JWT_SECRET requires at least 32 bytes')
  const key = new TextEncoder().encode(secret)

  async function signSession(database: IamStore, sid: string, refreshToken: string) {
    const identity = await database.findSession(sid)
    if (!identity) return null

    const { id, role, permissions } = identity
    const accessToken = await new SignJWT({ sid, role }).setProtectedHeader({ alg: 'HS256' })
      .setSubject(id).setIssuer(jwtOptions.issuer).setAudience(jwtOptions.audience)
      .setIssuedAt().setExpirationTime('5m').sign(key)
    return { refreshToken, body: { accessToken, role, permissions } }
  }

  async function generateSession(database: IamStore, user: Credentials) {
    const token = randomBytes(32).toString('hex')
    const sid = await database.createSession(user, digest(token))
    return sid ? signSession(database, sid, token) : null
  }

  return {
    generateSession,
    async authenticate(bearer: string): Promise<Identity | null> {
      try {
        const { payload } = await jwtVerify(bearer, key, {
          ...jwtOptions, algorithms: ['HS256'], requiredClaims: ['sub', 'exp', 'sid'],
        })
        if (typeof payload.sid !== 'string' || !payload.sub || payload.exp === undefined) return null
        const identity = await store.findSession(payload.sid, payload.sub)
        return identity && { ...identity, exp: payload.exp }
      } catch (error) {
        if (error instanceof errors.JOSEError) return null
        throw error
      }
    },
    async login(username: string, password: string) {
      const credentials = await store.findCredentials(username)
      dummyHash ??= bcrypt.hash(randomBytes(32).toString('hex'), 12)
      const hash = credentials?.passwordHash ?? await dummyHash
      if (!await bcrypt.compare(password, hash) || !credentials || bcrypt.truncates(password)) return null
      await store.pruneSessions()
      return generateSession(store, credentials)
    },
    async refresh(previous: string) {
      if (!previous) return null
      const token = randomBytes(32).toString('hex')
      const sid = await store.rotateSession(digest(previous), digest(token))
      return sid ? signSession(store, sid, token) : null
    },
    async logout(token: string) {
      if (token) await store.revokeSession(digest(token))
    },
  }
}
