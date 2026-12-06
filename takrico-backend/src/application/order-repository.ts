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

export interface OrderRepository {
  findRequest(requestHash: string): Promise<OrderSubmission | null>
  insert(order: NewOrder): Promise<OrderSubmission>
  getPublic(id: string, trackingHash: string): Promise<OrderStatusView | null>
  getPublicByShortCode(shortCode: string): Promise<OrderStatusView | null>
  list(filters: OrderFilters, limit: number, offset: number): Promise<OrderRecord[]>
  getState(id: string): Promise<Pick<OrderStatusView, 'status' | 'mode'> | null>
  updateStatus(id: string, previous: OrderStatus, next: OrderStatus): Promise<OrderStatusView | null>
}
