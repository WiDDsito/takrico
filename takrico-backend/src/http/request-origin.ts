import type { FastifyReply, FastifyRequest } from 'fastify'

export function requireMutationOrigin(origin: string) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && request.headers.origin !== origin) {
      return reply.code(403).send({ code: 'ORIGIN_FORBIDDEN' })
    }
  }
}
