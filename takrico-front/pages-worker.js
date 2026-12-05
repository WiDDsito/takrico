export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname !== '/health' && url.pathname !== '/api' && !url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request)
    }
    if (!env.TAKRICO_API_ORIGIN || !env.TAKRICO_PROXY_KEY) {
      return Response.json({ code: 'API_UNAVAILABLE' }, { status: 503 })
    }
    const target = new URL(env.TAKRICO_API_ORIGIN)
    target.pathname = url.pathname
    target.search = url.search
    const proxied = new Request(target, request)
    proxied.headers.set('x-takrico-proxy-key', env.TAKRICO_PROXY_KEY)
    proxied.headers.set('x-takrico-client-ip', request.headers.get('CF-Connecting-IP') ?? '')
    return fetch(proxied, { redirect: 'manual' })
  },
}
