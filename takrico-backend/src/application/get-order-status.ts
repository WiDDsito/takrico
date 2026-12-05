import { digest } from './digest.ts'
import type { OrderRepository } from './order-repository.ts'

export function getOrderStatus(repository: OrderRepository, id: string, token: unknown) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{16}$/.test(token)) return null
  return repository.getPublic(id, digest(token))
}
