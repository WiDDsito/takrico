import { normalizeShortCode } from '../domain/order.ts'
import type { OrderRepository } from './order-repository.ts'

export function getOrderByCode(repository: OrderRepository, rawCode: unknown) {
  const code = normalizeShortCode(rawCode)
  return code === null ? null : repository.getPublicByShortCode(code)
}
