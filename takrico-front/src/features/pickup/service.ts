import { api, json } from '../../api/client'
import type { Item, Payment, Quote } from './types'
export const preparePickup = (paymentMethod: Payment, items: Item[]) =>
  api<Quote>('/pickup/prepare', json('POST', { paymentMethod, items }))
