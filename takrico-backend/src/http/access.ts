import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { IamRepository } from '../application/iam-repository.ts'
import { createInvitation, revokeInvitation, validateInvitation, opaqueTokenPattern } from '../application/manage-invitations.ts'
import { requestPasswordReset, resetPassword } from '../application/password-recovery.ts'
import type { RecoveryMailer } from '../application/password-recovery.ts'
import { registerAdmin, setupAdmin } from '../application/register-admin.ts'
import type { AdminRegistration } from '../application/register-admin.ts'
import { AccessError } from '../domain/iam.ts'
import { authorizeRole } from './iam.ts'
import type { createIAM } from './iam.ts'
import { createRateLimiter } from './rate-limit.ts'
import { requireMutationOrigin } from './request-origin.ts'
import { adminPasswordSchema, adminUsernameSchema, object } from './schemas.ts'

const token = { type: 'string', pattern: opaqueTokenPattern }

interface Dependencies {
  repository: IamRepository
  iam: ReturnType<typeof createIAM>
  mailer: RecoveryMailer
  origin: string
  setupCode?: string
}

export function registerAccess(app: FastifyInstance, { repository, iam, mailer, origin, setupCode }: Dependencies) {
  const adminOnly = authorizeRole(['ADMIN'])
  const guard = [iam.authenticateJWT, adminOnly]
  const limits = createRateLimiter({ limit: 30, windowMs: 60_000 })
  async function limit(request: FastifyRequest, reply: FastifyReply) {
    if (!limits.take(request.ip)) return reply.code(429).send({ code: 'RATE_LIMIT' })
  }

  app.addHook('onRequest', async (_request, reply) => { reply.header('Cache-Control', 'no-store') })
  app.addHook('onRequest', requireMutationOrigin(origin))
  iam.loginRoute(app)

  app.get('/setup-status', async () => ({ requiresSetup: !await repository.hasAdmin() }))
  app.post<{ Body: AdminRegistration & { code: string } }>('/setup', {
    onRequest: limit,
    schema: { body: object({
      username: adminUsernameSchema, password: adminPasswordSchema, code: { type: 'string', maxLength: 256 },
    }) },
  }, async (request, reply) => {
    await setupAdmin(repository, request.body, request.body.code, setupCode)
    return reply.code(201).send({ created: true })
  })

  app.post<{ Body: AdminRegistration & { confirmPassword: string } }>('/register', {
    schema: { body: object({
      username: adminUsernameSchema, password: adminPasswordSchema, confirmPassword: adminPasswordSchema,
    }) },
    onRequest: [limit, async (request, reply) => {
      if (request.headers['x-invitation-token'] !== undefined) return
      await iam.authenticateJWT(request, reply)
      if (!reply.sent) await adminOnly(request, reply)
    }],
  }, async (request, reply) => {
    const { password, confirmPassword } = request.body
    if (password !== confirmPassword) throw new AccessError('PASSWORD_MISMATCH')
    const header = request.headers['x-invitation-token']
    const invitation = header === undefined ? undefined : {
      token: typeof header === 'string' ? header : '', forbidden: true,
    }
    const session = await registerAdmin(repository, request.body, invitation, async (store, user) => {
      const generated = await iam.generateSession(store, user)
      if (!generated) throw new Error('Session creation failed')
      return generated
    })
    return iam.sendSession(reply, session, 201)
  })

  app.post<{ Body: { email?: string } }>('/invitations', {
    onRequest: guard,
    schema: { body: { type: 'object', additionalProperties: false, properties: {
      email: { type: 'string', format: 'email', maxLength: 100 },
    } } },
  }, async (request, reply) => {
    const { token, ...invitation } = await createInvitation(repository, request.identity!.id, request.body.email)
    return reply.code(201).send({ ...invitation, url: origin + '/admin/invite#token=' + token })
  })

  app.get('/invitations', { onRequest: guard }, async () => ({ invitations: await repository.listInvitations() }))

  app.delete<{ Params: { id: string } }>('/invitations/:id', {
    onRequest: guard, schema: { params: object({ id: { type: 'string', format: 'uuid' } }) },
  }, async (request, reply) => {
    await revokeInvitation(repository, request.params.id)
    return reply.code(204).send()
  })

  app.get<{ Params: { token: string } }>('/invitations/validate/:token', {
    schema: { params: object({ token }) },
  }, async request => validateInvitation(repository, request.params.token))

  app.post<{ Body: AdminRegistration & { token: string } }>('/invitations/accept', {
    onRequest: limit,
    schema: { body: object({ token, username: adminUsernameSchema, password: adminPasswordSchema }) },
  }, async (request, reply) => {
    const invitation = { token: request.body.token, forbidden: false }
    await registerAdmin(repository, request.body, invitation, async () => undefined)
    return reply.code(201).send({ created: true })
  })

  app.post<{ Body: { username: string } }>('/forgot-password', {
    onRequest: limit,
    schema: { body: object({ username: { type: 'string', minLength: 1, maxLength: 100 } }) },
  }, async request => {
    await requestPasswordReset(repository, mailer, request.body.username)
    return { requested: true }
  })

  app.post<{ Body: { token: string; new_password: string } }>('/reset-password', {
    onRequest: limit,
    schema: { body: object({ token, new_password: adminPasswordSchema }) },
  }, async (request, reply) => {
    await resetPassword(repository, request.body.token, request.body.new_password)
    return reply.code(204).send()
  })
}
