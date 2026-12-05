import type { AdminProduct, StoreProfile } from '../domain/menu.ts'

export type StoreUpdate = Omit<StoreProfile, 'isOpen'>

export interface StoreRepository {
  getStore(): Promise<StoreProfile>
  updateStore(store: StoreUpdate): Promise<void>
  listProducts(): Promise<AdminProduct[]>
  saveProduct(product: AdminProduct): Promise<void>
}
