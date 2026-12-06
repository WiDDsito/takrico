import { randomInt } from 'node:crypto'

export const orderStatuses = ['RECIBIDO', 'EN_PREPARACION', 'LISTO_PARA_RECOGER', 'EN_CAMINO', 'ENTREGADO'] as const
export type OrderStatus = typeof orderStatuses[number]
export type OrderMode = 'pickup' | 'delivery'

export interface OrderStatusView {
  order_id: string
  short_code?: string | null
  status: OrderStatus
  mode: OrderMode
  created_at: Date
  updated_at: Date
}

export interface PaymentDetails {
  phone: string
  holder: string | null
}

export interface OrderDetails {
  message: string
  address: string
  notes: string
  payment: PaymentDetails | null
  whatsappPhone: string
}

export interface OrderRecord extends OrderStatusView {
  short_code: string | null
  customer: string
  total_cents: number
  details: OrderDetails
}

const shortCodeAlphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const shortCodeLength = 6
const shortCodePattern = new RegExp(`^[${shortCodeAlphabet}]{${shortCodeLength}}$`)

export function generateShortCode(): string {
  return Array.from({ length: shortCodeLength }, () => shortCodeAlphabet.charAt(randomInt(shortCodeAlphabet.length))).join('')
}

export function normalizeShortCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const code = raw.trim().toUpperCase().replace(/^TKR-/, '')
  return shortCodePattern.test(code) ? code : null
}

export function nextOrderStatus(status: OrderStatus, mode: OrderMode): OrderStatus | null {
  switch (status) {
    case 'RECIBIDO': return 'EN_PREPARACION'
    case 'EN_PREPARACION': return mode === 'pickup' ? 'LISTO_PARA_RECOGER' : 'EN_CAMINO'
    case 'LISTO_PARA_RECOGER':
    case 'EN_CAMINO': return 'ENTREGADO'
    case 'ENTREGADO': return null
  }
}
