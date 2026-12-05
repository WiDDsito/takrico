import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { createAdminSessions, refreshMaxAge } from '../application/admin-sessions.ts'
import type { IamRepository } from '../application/iam-repository.ts'
import { createAdminUser } from '../application/register-admin.ts'
import type { AdminRegistration } from '../application/register-admin.ts'
import type { Identity, Role } from '../domain/iam.ts'
import { createRateLimiter } from './rate-limit.ts'
import { requireMutationOrigin } from './request-origin.ts'
import { adminNameSchema, adminPasswordSchema, adminUsernameSchema, loginSchema, object } from './schemas.ts'

declare module 'fastify' {
  interface FastifyRequest { identity?: Identity }
}

export function authorizeRole(roles: Role[], permission?: string) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const identity = request.identity
    if (!identity || !roles.includes(identity.role) || (permission && !identity.permissions.includes(permission))) {
      return reply.code(403).send({ code: 'FORBIDDEN' })
    }
  }
}

type Session = NonNullable<Awaited<ReturnType<ReturnType<typeof createAdminSessions>['login']>>>

export function createIAM(repository: IamRepository, options: { secret: string; origin: string; secureCookie: boolean }) {
  const { secret, origin, secureCookie } = options
  const sessions = createAdminSessions(repository, secret)
  const attempts = createRateLimiter({ limit: 10, windowMs: 15 * 60_000 })
  const cookie = secureCookie ? '__Secure-takrico_refresh' : 'takrico_refresh'
  const secure = secureCookie ? '; Secure' : ''
  const cookieHeader = (value: string, age: number) =>
    cookie + '=' + value + '; Path=/api/auth; HttpOnly' + secure + '; SameSite=Strict; Max-Age=' + age
  const refreshValue = (request: FastifyRequest) => request.headers.cookie?.split(';')
    .map(part => part.trim()).find(part => part.startsWith(cookie + '='))?.slice(cookie.length + 1) ?? ''
  const denied = (reply: FastifyReply) => reply.code(401).send({ code: 'ADMIN_SESSION_REQUIRED' })

  async function authenticateJWT(request: FastifyRequest, reply: FastifyReply) {
    const bearer = request.headers.authorization?.match(/^Bearer (\S+)$/)?.[1]
    const identity = bearer && await sessions.authenticate(bearer)
    if (!identity) return denied(reply)
    request.identity = identity
  }

  function sendSession(reply: FastifyReply, session: Session, status = 200) {
    return reply.header('Set-Cookie', cookieHeader(session.refreshToken, refreshMaxAge)).code(status).send(session.body)
  }

  type LoginBody = { username: string; password: string }
  async function login(request: FastifyRequest<{ Body: LoginBody }>, reply: FastifyReply) {
    if (!attempts.take(request.ip)) return reply.code(429).send({ code: 'TOO_MANY_ATTEMPTS' })
    const { username, password } = request.body
    const session = await sessions.login(username, password)
    if (!session) return reply.code(401).send({ code: 'INVALID_CREDENTIALS' })
    attempts.reset(request.ip)
    return sendSession(reply, session)
  }

  function loginRoute(app: FastifyInstance) {
    app.post<{ Body: LoginBody }>('/login', { schema: { body: loginSchema } }, login)
  }

  function register(app: FastifyInstance) {
    app.addHook('onRequest', async (_request, reply) => { reply.header('Cache-Control', 'no-store') })
    app.addHook('onRequest', requireMutationOrigin(origin))
    loginRoute(app)

    const credentials = object({ username: adminUsernameSchema, password: adminPasswordSchema })
    app.post<{ Body: AdminRegistration }>('/register-admin', {
      onRequest: [authenticateJWT, authorizeRole(['ADMIN'])],
      schema: { body: { ...credentials, properties: { ...credentials.properties, name: adminNameSchema } } },
    }, async (request, reply) => {
      const { id, name, username, role } = await createAdminUser(repository, request.body)
      return reply.code(201).send({ id, name, username, role })
    })

    app.post('/refresh', async (request, reply) => {
      const session = await sessions.refresh(refreshValue(request))
      return session ? sendSession(reply, session) : denied(reply)
    })

    app.post('/logout', async (request, reply) => {
      await sessions.logout(refreshValue(request))
      return reply.header('Set-Cookie', cookieHeader('', 0)).code(204).send()
    })
  }

  return { register, authenticateJWT, loginRoute, sendSession, generateSession: sessions.generateSession }
}
