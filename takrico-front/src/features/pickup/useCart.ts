import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { SetStateAction } from 'react'
import type { Item } from './types'

interface Cart {
  items: Item[]
  setItems: (change: SetStateAction<Item[]>) => void
}
const useCartStore = create<Cart>()(persist((set) => ({
  items: [],
  setItems: change => set(state => ({
    items: typeof change === 'function' ? change(state.items) : change,
  })),
}), { name: 'takrico-cart-v1' }))

export function useCart() {
  const { items, setItems } = useCartStore()
  return [items, setItems] as const
}
