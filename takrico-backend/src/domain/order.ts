export const orderStatuses = ['RECIBIDO', 'EN_PREPARACION', 'LISTO_PARA_RECOGER', 'EN_CAMINO', 'ENTREGADO'] as const
export type OrderStatus = typeof orderStatuses[number]
export type OrderMode = 'pickup' | 'delivery'

export interface OrderStatusView {
  order_id: string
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
  customer: string
  total_cents: number
  details: OrderDetails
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
