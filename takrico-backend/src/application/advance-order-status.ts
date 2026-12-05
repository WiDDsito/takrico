import { nextOrderStatus } from '../domain/order.ts'
import type { OrderStatus } from '../domain/order.ts'
import type { OrderRepository } from './order-repository.ts'

export async function advanceOrderStatus(repository: OrderRepository, id: string, status: OrderStatus) {
  const current = await repository.getState(id)
  if (!current || nextOrderStatus(current.status, current.mode) !== status) return null
  return repository.updateStatus(id, current.status, status)
}
