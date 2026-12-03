export type Presentation = { id: string; label: string | null; priceCents: number }
export type Product = {
  id: string; name: string; category: string; description: string | null
  imageUrl: string | null; presentations: Presentation[]; sauces: string[]
}
export type Menu = { currency: 'PEN'; isOpen: boolean; products: Product[] }
