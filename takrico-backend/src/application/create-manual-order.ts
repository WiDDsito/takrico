import { randomBytes, randomUUID } from 'node:crypto'
import type { OrderMode } from '../domain/order.ts'
import { digest } from './digest.ts'
import type { OrderRepository } from './order-repository.ts'

export interface ManualOrderInput {
  mode: OrderMode
  customer: string
  summary: string
  total_cents?: number
  address?: string
  notes?: string
}

export async function createManualOrder(repository: OrderRepository, input: ManualOrderInput) {
  const customer = input.customer.trim()
  const message = input.summary.trim()
  const address = input.address?.trim() ?? ''
  const totalCents = input.total_cents ?? 0
  if (!customer || !message || (input.mode === 'delivery' && !address) ||
      !Number.isSafeInteger(totalCents) || totalCents < 0) {
    return { code: 'INVALID_REQUEST' } as const
  }

  const order = await repository.insert({
    requestHash: digest('manual:' + randomUUID()),
    trackingHash: digest(randomBytes(12).toString('base64url')),
    payloadHash: digest(JSON.stringify(input)),
    mode: input.mode,
    customer,
    totalCents,
    details: { message, address, notes: input.notes?.trim() ?? '', payment: null, whatsappPhone: '' },
  })
  return { order_id: order.order_id, short_code: order.short_code }
}
