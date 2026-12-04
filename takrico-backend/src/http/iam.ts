import { createHash, randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { SignJWT, jwtVerify, errors } from 'jose'
import type { Pool, PoolClient } from 'pg'
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { loginSchema, object } from './schemas.ts'

export const digest = (value: string) => createHash('sha256').update(value).digest('hex')
type Identity = { id: string; role: string; permissions: string[]; exp: number }
declare module 'fastify' {
  interface FastifyRequest { identity?: Identity }
}
const identityQuery = `SELECT u.id,u.role,r.permissions,s.id AS sid FROM refresh_sessions s
  JOIN users u ON u.id=s.user_id JOIN roles r ON r.name=u.role WHERE s.expires_at>now()`
const cookie = '__Secure-takrico_refresh'
const cookieHeader = (value: string, age: number) =>
  cookie + '=' + value + '; Path=/api/auth; HttpOnly; Secure; SameSite=Strict; Max-Age=' + age
const refreshValue = (request: FastifyRequest) => request.headers.cookie?.split(';')
  .map(part => part.trim()).find(part => part.startsWith(cookie + '='))?.slice(cookie.length + 1) ?? ''

export function authorizeRole(roles: string[], permission?: string) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const identity = request.identity
    if (!identity || !roles.includes(identity.role) || (permission && !identity.permissions.includes(permission))) {
      return reply.code(403).send({ code: 'FORBIDDEN' })
    }
  }
}

export function createIAM(pool: Pool, secret: string, origin: string) {
  if (Buffer.byteLength(secret) < 32) throw new Error('JWT_SECRET requires at least 32 bytes')
  const key = new TextEncoder().encode(secret)
  const jwtOptions = { issuer: 'takrico', audience: 'takrico-admin' }
  const denied = (reply: FastifyReply) => reply.code(401).send({ code: 'ADMIN_SESSION_REQUIRED' })
  const dummyHash = bcrypt.hashSync(randomBytes(32).toString('hex'), 12)
  async function authenticateJWT(request: FastifyRequest, reply: FastifyReply) {
    const bearer = request.headers.authorization?.match(/^Bearer (\S+)$/)?.[1]
    if (!bearer) return denied(reply)
    try {
      const { payload } = await jwtVerify(bearer, key, { ...jwtOptions, algorithms: ['HS256'], requiredClaims: ['sub','exp','sid'] })
      const { rows } = await pool.query(identityQuery + ' AND s.id=$1 AND u.id=$2', [payload.sid, payload.sub])
      if (!rows[0]) return denied(reply)
      request.identity = { ...rows[0], exp: payload.exp! }
    } catch (error) {
      if (error instanceof errors.JOSEError) return denied(reply)
      throw error
    }
  }
  type Database = Pool | PoolClient
  async function signSession(db: Database, sid: string, refresh: string) {
    const { rows } = await db.query(identityQuery + ' AND s.id=$1', [sid])
    if (!rows[0]) return null
    const { id, role, permissions } = rows[0]
    const accessToken = await new SignJWT({ sid, role }).setProtectedHeader({ alg: 'HS256' })
      .setSubject(id).setIssuer(jwtOptions.issuer).setAudience(jwtOptions.audience)
      .setIssuedAt().setExpirationTime('5m').sign(key)
    return { cookie: cookieHeader(refresh, 28800), body: { accessToken, role, permissions } }
  }
  const tokenService = {
    async generateSession(db: Database, user: {id:string; password_hash:string}) {
      const token = randomBytes(32).toString('hex')
      const result = await db.query(`INSERT INTO refresh_sessions(user_id,token_hash,expires_at)
        SELECT id,$2,now()+interval '8 hours' FROM users WHERE id=$1 AND password_hash=$3
        FOR SHARE RETURNING id`, [user.id,digest(token),user.password_hash])
      return result.rowCount ? signSession(db,result.rows[0].id,token) : null
    },
  }
      const attempts = new Map<string, { count: number; until: number }>()
    const cleanup = setInterval(() => {
      for (const [ip, value] of attempts) if (value.until <= Date.now()) attempts.delete(ip)
    }, 60000).unref()
  function loginRoute(app: FastifyInstance) {
    app.post<{ Body: { username: string; password: string } }>('/login', { schema: { body: loginSchema } }, async (request, reply) => {
      let attempt = attempts.get(request.ip)
      if (!attempt || attempt.until <= Date.now()) {
        attempt = { count: 0, until: Date.now()+900000 }
        attempts.set(request.ip, attempt)
      }
      if (++attempt.count > 10) return reply.code(429).send({ code: 'TOO_MANY_ATTEMPTS' })
      const { username, password } = request.body
      const { rows } = await pool.query('SELECT id,password_hash FROM users WHERE username=$1 OR username=$2 ORDER BY (username=$1) DESC LIMIT 1', [username, username.trim()])
      if (!await bcrypt.compare(password, rows[0]?.password_hash ?? dummyHash) || !rows[0] || bcrypt.truncates(password)) {
        return reply.code(401).send({ code: 'INVALID_CREDENTIALS' })
      }
      attempts.delete(request.ip)
      await pool.query('DELETE FROM refresh_sessions WHERE expires_at<=now()')
      const session = await tokenService.generateSession(pool,rows[0])
      return session ? reply.header('Set-Cookie',session.cookie).send(session.body) : denied(reply)
    })
  }
  function register(app: FastifyInstance) {
    app.addHook('onClose', async () => { clearInterval(cleanup) })
    app.addHook('onRequest', async (request, reply) => {
      reply.header('Cache-Control','no-store')
      if (request.headers.origin !== origin) return reply.code(403).send({ code: 'ORIGIN_FORBIDDEN' })
    })
    loginRoute(app)
    app.post<{ Body: { name: string; username: string; password: string } }>('/register-admin', {
      onRequest: [authenticateJWT, authorizeRole(['ADMIN'])],
      schema: { body: object({
        name: { type: 'string', pattern: '\\S', maxLength: 100 },
        username: { type: 'string', maxLength: 100, anyOf: [
          { pattern: '^[a-zA-Z0-9][a-zA-Z0-9._-]{2,99}$' }, { format: 'email', pattern: '@[^@]+\\.[^@]+$' },
        ] },
        password: { type: 'string', maxLength: 72 },
      }) },
    }, async (request, reply) => {
      const { name, username, password } = request.body
      if (Array.from(password).length < 12 || bcrypt.truncates(password) ||
          !/\p{L}/u.test(password) || !/\p{N}/u.test(password)) {
        return reply.code(400).send({ code: 'WEAK_PASSWORD' })
      }
      const hash = await bcrypt.hash(password, 12)
      const result = await pool.query(
        `INSERT INTO users(name, username, password_hash, role) VALUES ($1,$2,$3,'ADMIN')
         ON CONFLICT(username) DO NOTHING RETURNING id, name, username, role`,
        [name.trim(), username, hash],
      )
      if (!result.rowCount) return reply.code(409).send({ code: 'USERNAME_TAKEN' })
      return reply.code(201).send(result.rows[0])
    })
    app.post('/refresh', async (request, reply) => {
      const token = randomBytes(32).toString('hex')
      const { rows } = await pool.query('UPDATE refresh_sessions SET token_hash=$1 WHERE token_hash=$2 AND expires_at>now() RETURNING id', [digest(token), digest(refreshValue(request))])
      const session = rows[0] && await signSession(pool, rows[0].id, token)
      return session ? reply.header('Set-Cookie',session.cookie).send(session.body) : denied(reply)
    })
    app.post('/logout', async (request, reply) => {
      await pool.query('DELETE FROM refresh_sessions WHERE token_hash=$1', [digest(refreshValue(request))])
      return reply.header('Set-Cookie', cookieHeader('',0)).code(204).send()
    })
  }
  return { register, authenticateJWT, loginRoute, tokenService }
}
