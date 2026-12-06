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
    note?: string
    addons?: Array<{ productId: string; presentationId: string; expectedPriceCents: number }>
  }>
}

export interface PickupContext {
  store: StoreProfile
  menu: MenuSnapshot
}

export type { PaymentDetails } from '../domain/order.ts'

const categoriesWithoutAddons = new Set(['Adicionales', 'Bebidas', 'Alitas', 'Menú Oriental'])

const paymentLabels = { in_store: 'Al recoger', yape: 'Yape', plin: 'Plin' }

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

  const lines: string[] = []
  const multipleLines = order.items.length > 1
  const detailIndent = multipleLines ? '   ' : ''
  let totalCents = 0
  for (const item of order.items) {
    const product = menu.products.find(({ id }) => id === item.productId)
    const presentation = product?.presentations.find(({ id }) => id === item.presentationId)
    if (!product || !presentation || item.sauces.some((sauce) => !product.sauces.includes(sauce))) {
      return { code: 'MENU_CHANGED' } as const
    }
    if (item.expectedPriceCents !== presentation.priceCents ||
        (item.addons?.length && categoriesWithoutAddons.has(product.category))) {
      return { code: 'MENU_CHANGED' } as const
    }

    const addons: string[] = []
    let addonsTotalCents = 0
    for (const addon of item.addons ?? []) {
      const extra = menu.products.find(product => product.id === addon.productId && product.category === 'Adicionales')
      const option = extra?.presentations.find(({ id }) => id === addon.presentationId)
      if (!extra || !option || option.priceCents !== addon.expectedPriceCents) {
        return { code: 'MENU_CHANGED' } as const
      }
      addonsTotalCents += option.priceCents
      addons.push(extra.name + ' (+' + soles(option.priceCents) + ')')
    }

    const subtotal = (presentation.priceCents + addonsTotalCents) * item.quantity
    totalCents += subtotal
    const label = presentation.label ? ' (' + presentation.label + ')' : ''
    const prefix = multipleLines ? '*' + (lines.length + 1) + '.* ' : ''
    const note = item.note?.trim()
    lines.push([
      prefix + item.quantity + ' × ' + product.name + label + (multipleLines ? ' — ' + soles(subtotal) : ''),
      item.sauces.length ? detailIndent + '• Cremas: ' + item.sauces.join(', ') : '',
      addons.length ? detailIndent + '• Adicionales: ' + addons.join(', ') : '',
      note ? detailIndent + '• Nota: ' + note : '',
    ].filter(Boolean).join('\n'))
  }

  const contact = []
  if (order.customer?.trim()) contact.push('*Cliente:* ' + order.customer.trim())
  if (order.mode === 'delivery' && order.address?.trim()) contact.push('*Dirección:* ' + order.address.trim())
  if (order.notes?.trim()) contact.push('*Indicaciones:* ' + order.notes.trim())
  const fulfillment = order.mode === 'delivery' ? 'Delivery' : 'Recojo'
  const message = [
    '¡Hola! 👋\nEste es mi pedido para: *' + fulfillment + '*',
    contact.join('\n'),
    lines.join('\n\n'),
    '*Total:* ' + soles(totalCents) + '\n*Pago:* ' + paymentLabels[order.paymentMethod],
  ].filter(Boolean).join('\n\n')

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
