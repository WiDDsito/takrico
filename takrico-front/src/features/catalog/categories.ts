export const menuCategories: readonly string[] = [
  'Salchipapas', 'Hamburguesas', 'Broster', 'Salchi-Broster', 'Mostrazos',
  'Enchiladas', 'Filetes y Nuggets', 'Extras', 'Bebidas', 'Adicionales',
]

const labels = new Map([
  ['Broster', 'Brosters'],
  ['Salchi-Broster', 'Salchi-Brosters'],
  ['Filetes y Nuggets', 'Filete y Nuggets'],
])

export function categoryLabel(category: string) {
  return labels.get(category) ?? category
}
