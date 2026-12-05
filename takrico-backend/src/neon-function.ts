import { timingSafeEqual } from 'node:crypto'
import { isIP } from 'node:net'
import { createBackend } from './backend.ts'

let server: Promise<string> | undefined

async function startServer() {
  const app = createBackend({ port: 0, trustProxy: 'loopback' })
  try {
    return await app.listen({ host: '127.0.0.1', port: 0 })
  } catch (error) {
    await app.close()
    throw error
  }
}

export default {
  async fetch(request: Request): Promise<Response> {
    const supplied = Buffer.from(request.headers.get('x-takrico-proxy-key') ?? '')
    const expected = Buffer.from(process.env.TAKRICO_PROXY_KEY ?? '')
    if (expected.length < 32 || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return new Response(null, { status: 403, headers: { 'Cache-Control': 'no-store' } })
    }

    server ??= startServer().catch(error => {
      server = undefined
      throw error
    })
    const input = new URL(request.url)
    const target = new URL(await server)
    target.pathname = input.pathname
    target.search = input.search

    const headers = new Headers(request.headers)
    const clientIp = headers.get('x-takrico-client-ip') ?? ''
    for (const header of ['host', 'connection', 'transfer-encoding', 'x-takrico-proxy-key',
      'x-takrico-client-ip', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto']) {
      headers.delete(header)
    }
    if (isIP(clientIp)) headers.set('x-forwarded-for', clientIp)

    const options: RequestInit & { duplex: 'half' } = {
      method: request.method,
      body: request.body,
      headers,
      duplex: 'half',
      redirect: 'manual',
      signal: request.signal,
    }
    return fetch(target, options)
  },
}
