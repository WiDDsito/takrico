import { createHmac } from 'node:crypto'
import type { OrderMode } from '../domain/order.ts'
import { digest } from './digest.ts'
import type { OrderRepository } from './order-repository.ts'
import { quoteOrder } from './prepare-pickup.ts'
import type { PickupContext, PickupRequest, PaymentDetails } from './prepare-pickup.ts'

export interface OrderInput extends PickupRequest {
  request_id: string
  mode: OrderMode
  customer: string
  address: string
  notes: string
}

export interface Pickup {
  getContext(): Promise<PickupContext>
  transfer: PaymentDetails
}

export async function createOrder(repository: OrderRepository, pickup: Pickup, trackingSecret: string, input: OrderInput) {
  if (input.mode === 'delivery' && (!input.address.trim() || input.paymentMethod === 'in_store')) {
    return { code: 'INVALID_REQUEST' } as const
  }

  const requestHash = digest(input.request_id)
  const token = createHmac('sha256', trackingSecret).update(input.request_id).digest().subarray(0, 12).toString('base64url')
  const trackingHash = digest(token)
  const payloadHash = digest(JSON.stringify([
    input.mode, input.customer, input.address, input.notes, input.paymentMethod,
    input.items.map(item => {
      const base = [item.productId, item.presentationId, item.quantity, item.expectedPriceCents, item.sauces]
      const note = item.note?.trim() ?? ''
      const addons = (item.addons ?? []).map(a => [a.productId, a.presentationId, a.expectedPriceCents])
      // Keep the original hash for requests saved before notes and add-ons.
      return note || addons.length ? [...base, note, addons] : base
    }),
  ]))

  let order = await repository.findRequest(requestHash)
  if (!order) {
    const quote = quoteOrder(await pickup.getContext(), input, pickup.transfer)
    if ('code' in quote) return quote
    order = await repository.insert({
      requestHash, payloadHash, trackingHash, mode: input.mode, customer: input.customer, totalCents: quote.totalCents,
      details: {
        message: quote.message, address: input.address, notes: input.notes,
        payment: quote.payment, whatsappPhone: quote.whatsappPhone,
      },
    })
  }

  if (order.payloadHash !== payloadHash) return { code: 'REQUEST_CONFLICT' } as const

  let trackingToken = token
  if (order.trackingHash !== trackingHash) {
    // Orders created before the HMAC change retain the tracking code originally issued.
    const oldToken = Buffer.from(digest('tracking:' + input.request_id), 'hex').subarray(0, 12).toString('base64url')
    if (order.trackingHash !== digest(oldToken)) throw new Error('Tracking key does not match existing order')
    trackingToken = oldToken
  }
  const { message, payment, whatsappPhone } = order.details
  return { order_id: order.order_id, short_code: order.short_code, tracking_token: trackingToken, message, payment, whatsappPhone }
}
