import type { MenuSnapshot } from '../domain/menu.ts'

export interface MenuRepository {
  getMenu(): Promise<MenuSnapshot>
}

export async function getMenu(repository: MenuRepository) {
  return { currency: 'PEN' as const, ...await repository.getMenu() }
}
