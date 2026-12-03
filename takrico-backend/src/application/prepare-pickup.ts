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

export interface PaymentDetails {
  phone: string
  holder: string | null
}

const paymentLabels = { in_store: 'Al llegar al local', yape: 'Yape', plin: 'Plin' }

export function preparePickup(
  { store, menu }: PickupContext,
  order: PickupRequest,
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

  const message = [
    'Hola, Ta K Rico. Este es mi pedido para recojo:',
    ...lines,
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
