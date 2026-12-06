import type { OrderDetails, OrderMode, OrderRecord, OrderStatus, OrderStatusView } from '../domain/order.ts'

export interface OrderSubmission {
  order_id: string
  short_code: string | null
  payloadHash: string
  trackingHash: string
  details: OrderDetails
}

export interface NewOrder extends Omit<OrderSubmission, 'order_id' | 'short_code'> {
  requestHash: string
  mode: OrderMode
  customer: string
  totalCents: number
}

export interface OrderFilters {
  status?: OrderStatus | 'active'
  mode?: OrderMode
}

export const salesPeriods = ['day', 'week', 'month', 'year'] as const
export type SalesPeriod = typeof salesPeriods[number]

export interface SalesBucket {
  label: string
  orders_count: number
  total_cents: number
}

export interface SalesOrderItem {
  order_id: string
  short_code: string | null
  customer: string
  mode: OrderMode
  total_cents: number
  created_at: Date
  summary: string
}

export interface SalesReport {
  period: SalesPeriod
  total_cents: number
  orders_count: number
  avg_ticket_cents: number
  pickup_cents: number
  delivery_cents: number
  buckets: SalesBucket[]
  orders: SalesOrderItem[]
}

export interface OrderRepository {
  findRequest(requestHash: string): Promise<OrderSubmission | null>
  insert(order: NewOrder): Promise<OrderSubmission>
  getPublic(id: string, trackingHash: string): Promise<OrderStatusView | null>
  getPublicByShortCode(shortCode: string): Promise<OrderStatusView | null>
  list(filters: OrderFilters, limit: number, offset: number): Promise<OrderRecord[]>
  getSales(period: SalesPeriod): Promise<SalesReport>
  getState(id: string): Promise<Pick<OrderStatusView, 'status' | 'mode'> | null>
  updateStatus(id: string, previous: OrderStatus, next: OrderStatus): Promise<OrderStatusView | null>
}
