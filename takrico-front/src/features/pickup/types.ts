export type Payment = 'in_store' | 'yape' | 'plin'
export type ItemAddon = {
  productId: string; presentationId: string; expectedPriceCents: number
}
export type Item = {
  productId: string; presentationId: string; expectedPriceCents: number; quantity: number; sauces: string[]
  addons?: ItemAddon[]; note?: string
}
export type Quote = {
  totalCents: number; message: string; whatsappPhone: string; whatsappUrl: string | null
  payment: { phone: string; holder: string | null } | null
}
