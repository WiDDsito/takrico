import type { Pool } from 'pg'
import type { OrderRecord, OrderStatusView } from '../domain/order.ts'
import type { OrderRepository, OrderSubmission } from '../application/order-repository.ts'

const publicFields = 'id AS order_id, status, mode, created_at, updated_at'
const submissionFields = 'id AS order_id, payload_hash AS "payloadHash", tracking_hash AS "trackingHash", details'

export function postgresOrderRepository(pool: Pool): OrderRepository {
  async function findRequest(requestHash: string) {
    const { rows } = await pool.query<OrderSubmission>(
      'SELECT ' + submissionFields + ' FROM orders WHERE request_hash = $1', [requestHash],
    )
    return rows[0] ?? null
  }

  return {
    findRequest,
    async insert(order) {
      const { rows } = await pool.query<OrderSubmission>(`
        INSERT INTO orders (request_hash, payload_hash, tracking_hash, mode, customer, total_cents, details)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (request_hash) DO NOTHING RETURNING ` + submissionFields,
      [order.requestHash, order.payloadHash, order.trackingHash, order.mode, order.customer, order.totalCents, order.details])
      // A concurrent insert can win the unique key. A fresh statement can read its committed row.
      const saved = rows[0] ?? await findRequest(order.requestHash)
      if (!saved) throw new Error('Order could not be saved')
      return saved
    },
    async getPublic(id, trackingHash) {
      const { rows } = await pool.query<OrderStatusView>(
        'SELECT ' + publicFields + ' FROM orders WHERE id = $1 AND tracking_hash = $2', [id, trackingHash],
      )
      return rows[0] ?? null
    },
    async list({ status, mode }, limit, offset) {
      const { rows } = await pool.query<OrderRecord>(`
        SELECT ${publicFields}, customer, total_cents::float8, details FROM orders
        WHERE ($1::order_status IS NULL OR status = $1) AND ($2::text IS NULL OR mode = $2)
        ORDER BY created_at DESC, id LIMIT $3 OFFSET $4`, [status, mode, limit, offset])
      return rows
    },
    async getState(id) {
      const { rows } = await pool.query<Pick<OrderStatusView, 'mode' | 'status'>>(
        'SELECT mode, status FROM orders WHERE id = $1', [id],
      )
      return rows[0] ?? null
    },
    async updateStatus(id, previous, next) {
      const { rows } = await pool.query<OrderStatusView>(
        'UPDATE orders SET status = $3, updated_at = now() WHERE id = $1 AND status = $2 RETURNING ' + publicFields,
        [id, previous, next],
      )
      return rows[0] ?? null
    },
  }
}
