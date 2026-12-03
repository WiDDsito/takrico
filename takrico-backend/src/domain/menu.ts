export interface MenuPresentation {
  id: string
  label: string | null
  priceCents: number
}

export interface MenuProduct {
  id: string
  category: string
  name: string
  description: string | null
  imageUrl?: string | null
  presentations: MenuPresentation[]
  sauces: string[]
}

export interface MenuSnapshot {
  opensAt?: string
  closesAt?: string
  isOpen: boolean
  products: MenuProduct[]
}

export interface StoreProfile {
  opensAt?: string
  closesAt?: string
  isOpen: boolean
  locationUrl: string
  whatsappPhone: string
  menuText: string
  menuImageUrl: string | null
}

export interface AdminProduct extends MenuProduct {
  imageUrl: string | null
  isAvailable: boolean
}
