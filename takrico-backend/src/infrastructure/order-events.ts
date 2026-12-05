import { EventEmitter } from 'node:events'
import { Client } from 'pg'

type Logger = { error(details: { err: unknown; retryMs?: number }, message: string): void }

export function listenForOrders(connectionString: string, logger: Logger) {
  const events = new EventEmitter().setMaxListeners(0)
  let closing = false
  let retry: ReturnType<typeof setTimeout> | undefined
  let delay = 1_000
  let disconnect: (() => Promise<void>) | undefined

  async function connect() {
    const client = new Client({ connectionString, keepAlive: true, connectionTimeoutMillis: 10_000, query_timeout: 10_000 })
    let ending: Promise<void> | undefined

    function stop(error?: unknown) {
      ending ??= (async () => {
        if (!closing) logger.error({ err: error, retryMs: delay }, 'PostgreSQL order feed disconnected')
        try {
          await client.end()
        } catch (endError) {
          logger.error({ err: endError }, 'PostgreSQL order feed close failed')
        }
        if (!closing) {
          retry = setTimeout(() => { void connect() }, delay).unref()
          delay = Math.min(delay * 2, 30_000)
        }
      })()
      return ending
    }

    disconnect = stop
    client.on('notification', ({ channel, payload }) => {
      if (channel === 'takrico_orders' && payload) {
        events.emit(payload)
        events.emit('all')
      }
    })
    client.on('error', error => { void stop(error) })
    client.once('end', () => { void stop(new Error('PostgreSQL connection ended')) })

    try {
      await client.connect()
      if (closing || ending) return
      await client.query('LISTEN takrico_orders')
      if (closing || ending) return
      delay = 1_000
      events.emit('resync')
    } catch (error) {
      await stop(error)
    }
  }

  void connect()
  return {
    events,
    async close() {
      closing = true
      clearTimeout(retry)
      await disconnect?.()
    },
  }
}
