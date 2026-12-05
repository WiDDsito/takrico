import type { OrderFilters, OrderRepository } from './order-repository.ts'

export async function listOrders(repository: OrderRepository, filters: OrderFilters, page: number) {
  const pageSize = 50
  const orders = await repository.list(filters, pageSize + 1, page * pageSize)
  return { orders: orders.slice(0, pageSize), more: orders.length > pageSize }
}
