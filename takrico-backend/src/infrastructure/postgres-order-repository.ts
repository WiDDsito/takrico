import pg from 'pg'
import type { Pool } from 'pg'
import { generateShortCode } from '../domain/order.ts'
import type { OrderRecord, OrderStatusView } from '../domain/order.ts'
import { summarizeSales } from '../application/get-sales.ts'
import type { OrderRepository, OrderSubmission, SalesOrderItem, SalesPeriod } from '../application/order-repository.ts'

const statusFields = 'id AS order_id, status, mode, created_at, updated_at'
const publicFields = statusFields + ', short_code'
const submissionFields = 'id AS order_id, short_code, payload_hash AS "payloadHash", tracking_hash AS "trackingHash", details'
const maxCodeAttempts = 5
const salesTimeZone = 'America/Lima'
const salesWindows = {
  day: { unit: 'day', daysBack: 0, label: 'HH24:00' },
  week: { unit: 'day', daysBack: 6, label: 'YYYY-MM-DD' },
  month: { unit: 'month', daysBack: 0, label: 'YYYY-MM-DD' },
  year: { unit: 'year', daysBack: 0, label: 'YYYY-MM' },
} satisfies Record<SalesPeriod, { unit: string; daysBack: number; label: string }>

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
      for (let attempt = 1; attempt <= maxCodeAttempts; attempt++) {
        try {
          const { rows } = await pool.query<OrderSubmission>(`
            INSERT INTO orders (request_hash, payload_hash, tracking_hash, mode, customer, total_cents, details, short_code)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            ON CONFLICT (request_hash) DO NOTHING RETURNING ` + submissionFields,
          [order.requestHash, order.payloadHash, order.trackingHash, order.mode, order.customer, order.totalCents,
            order.details, generateShortCode()])
          // A fresh statement can read a row committed by a concurrent insert with the same request key.
          const saved = rows[0] ?? await findRequest(order.requestHash)
          if (!saved) throw new Error('Order could not be saved')
          return saved
        } catch (error) {
          if (!(error instanceof pg.DatabaseError && error.code === '23505' && error.constraint === 'orders_short_code_idx')) {
            throw error
          }
        }
      }
      throw new Error('Could not allocate a unique order tracking code')
    },
    async getPublic(id, trackingHash) {
      const { rows } = await pool.query<OrderStatusView>(
        'SELECT ' + statusFields + ' FROM orders WHERE id = $1 AND tracking_hash = $2', [id, trackingHash],
      )
      return rows[0] ?? null
    },
    async getPublicByShortCode(shortCode) {
      const { rows } = await pool.query<OrderStatusView>(
        'SELECT ' + publicFields + ' FROM orders WHERE short_code = $1', [shortCode],
      )
      return rows[0] ?? null
    },
    async list({ status, mode }, limit, offset) {
      const activeOnly = status === 'active'
      const statusFilter = activeOnly ? null : status
      const orderBy = activeOnly ? 'created_at ASC, id' : 'created_at DESC, id'
      const { rows } = await pool.query<OrderRecord>(`
        SELECT ${publicFields}, customer, total_cents::float8, details FROM orders
        WHERE ($1::order_status IS NULL OR status = $1)
          AND (NOT $2::boolean OR status <> 'ENTREGADO')
          AND ($3::text IS NULL OR mode = $3)
        ORDER BY ${orderBy} LIMIT $4 OFFSET $5`, [statusFilter, activeOnly, mode, limit, offset])
      return rows
    },
    async getSales(period) {
      const { unit, daysBack, label } = salesWindows[period]
      const { rows } = await pool.query<SalesOrderItem & { bucket: string }>(`
        SELECT id AS order_id, short_code, customer, mode, total_cents::float8, created_at,
          COALESCE(details->>'message', '') AS summary,
          to_char(created_at AT TIME ZONE $1::text, $4) AS bucket
        FROM orders
        WHERE status = 'ENTREGADO'
          AND created_at >= (
            (date_trunc($2, CURRENT_TIMESTAMP AT TIME ZONE $1::text) - make_interval(days => $3))
            AT TIME ZONE $1::text
          )
          AND created_at <= CURRENT_TIMESTAMP
        ORDER BY created_at DESC, id`, [salesTimeZone, unit, daysBack, label])
      return summarizeSales(period, rows)
    },
    async getState(id) {
      const { rows } = await pool.query<Pick<OrderStatusView, 'mode' | 'status'>>(
        'SELECT mode, status FROM orders WHERE id = $1', [id],
      )
      return rows[0] ?? null
    },
    async updateStatus(id, previous, next) {
      const { rows } = await pool.query<OrderStatusView>(
        'UPDATE orders SET status = $3, updated_at = now() WHERE id = $1 AND status = $2 RETURNING ' + statusFields,
        [id, previous, next],
      )
      return rows[0] ?? null
    },
  }
}
