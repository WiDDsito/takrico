import type { Product } from './types'

export const menuCategories: readonly string[] = [
  'Salchipapas', 'Hamburguesas', 'Broster', 'Salchi-Broster', 'Mostrazos',
  'Alitas', 'Enchiladas', 'Filetes y Nuggets', 'Menú Oriental', 'Extras', 'Bebidas', 'Adicionales',
]

export const categoriesWithoutAddons: ReadonlySet<string> = new Set(['Adicionales', 'Bebidas', 'Alitas', 'Menú Oriental'])

const labels = new Map([
  ['Alitas', 'Ricas Alitas'],
  ['Broster', 'Brosters'],
  ['Salchi-Broster', 'Salchi-Brosters'],
  ['Filetes y Nuggets', 'Filete y Nuggets'],
])

export function orderedCategories(products: readonly Pick<Product, 'category'>[]): string[] {
  const categories = new Set(products.map(product => product.category))
  return [
    ...menuCategories.filter(category => categories.has(category)),
    ...[...categories].filter(category => !menuCategories.includes(category)).sort((a, b) => a.localeCompare(b, 'es')),
  ]
}

export function categoryLabel(category: string) {
  return labels.get(category) ?? category
}
