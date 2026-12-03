import { EventEmitter } from 'node:events'
import { Client } from 'pg'

export async function listenForOrders(connectionString: string) {
  const events = new EventEmitter().setMaxListeners(0)
  let client: Client
  let closing = false
  let retry: ReturnType<typeof setTimeout>
  async function connect() {
    const connection = new Client({ connectionString, connectionTimeoutMillis: 3000 })
    client = connection
    connection.on('notification', ({ payload }) => {
      if (payload) {
        events.emit(payload)
        events.emit('all')
      }
    })
    connection.on('error', () => { void connection.end().catch(() => {}) })
    connection.once('end', () => {
      if (!closing) retry = setTimeout(() => void connect().catch(() => {}), 1000)
    })
    await connection.connect()
    await connection.query('LISTEN takrico_orders')
    events.emit('resync')
  }
  await connect()
  return { events, async close() { closing = true; clearTimeout(retry); await client.end() } }
}
