import type { OrderMode, PaymentDetails } from '../domain/order.ts'
import type { MenuSnapshot, StoreProfile } from '../domain/menu.ts'

export type PaymentMethod = 'in_store' | 'yape' | 'plin'

export interface PickupRequest {
  paymentMethod: PaymentMethod
  items: Array<{
    productId: string
    presentationId: string
    expectedPriceCents: number
    quantity: number
    sauces: string[]
  }>
}

export interface PickupContext {
  store: StoreProfile
  menu: MenuSnapshot
}

export type { PaymentDetails } from '../domain/order.ts'

const paymentLabels = { in_store: 'Al llegar al local', yape: 'Yape', plin: 'Plin' }

interface QuoteRequest extends PickupRequest {
  mode: OrderMode
  customer?: string
  address?: string
  notes?: string
}

export function preparePickup(context: PickupContext, order: PickupRequest, transfer: PaymentDetails) {
  return quoteOrder(context, { ...order, mode: 'pickup' }, transfer)
}

export function quoteOrder(
  { store, menu }: PickupContext,
  order: QuoteRequest,
  transfer: PaymentDetails,
) {
  if (!store.isOpen) return { code: 'STORE_CLOSED' } as const

  const lines = []
  let totalCents = 0
  for (const item of order.items) {
    const product = menu.products.find(({ id }) => id === item.productId)
    const presentation = product?.presentations.find(({ id }) => id === item.presentationId)
    if (!product || !presentation || item.sauces.some((sauce) => !product.sauces.includes(sauce))) {
      return { code: 'MENU_CHANGED' } as const
    }
    if (item.expectedPriceCents !== presentation.priceCents) {
      return { code: 'MENU_CHANGED' } as const
    }

    const subtotal = presentation.priceCents * item.quantity
    totalCents += subtotal
    const label = presentation.label ? ' (' + presentation.label + ')' : ''
    const sauces = item.sauces.length ? ' · Cremas: ' + item.sauces.join(', ') : ''
    lines.push(item.quantity + ' × ' + product.name + label + sauces + ' · ' + soles(subtotal))
  }

  const contact = []
  if (order.customer?.trim()) contact.push('Cliente: ' + order.customer.trim())
  if (order.mode === 'delivery' && order.address?.trim()) contact.push('Dirección: ' + order.address.trim())
  if (order.notes?.trim()) contact.push('Indicaciones: ' + order.notes.trim())
  const fulfillment = order.mode === 'delivery' ? 'delivery' : 'recojo'
  const message = [
    'Hola, Ta K Rico. Este es mi pedido para ' + fulfillment + ':',
    ...lines,
    ...contact,
    'Total: ' + soles(totalCents),
    'Pago: ' + paymentLabels[order.paymentMethod],
  ].join('\n')

  const whatsappUrl = 'https://wa.me/' + store.whatsappPhone.slice(1) +
    '?text=' + encodeURIComponent(message)

  return {
    totalCents,
    message,
    whatsappPhone: store.whatsappPhone,
    whatsappUrl: whatsappUrl.length <= 8000 ? whatsappUrl : null,
    payment: order.paymentMethod === 'in_store' ? null : transfer,
  }
}

function soles(cents: number) {
  return 'S/ ' + (cents / 100).toFixed(2)
}
