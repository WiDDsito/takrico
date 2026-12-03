import type { AdminProduct, StoreProfile } from '../domain/menu.ts'

export interface StoreRepository {
  getStore(): Promise<StoreProfile>
  updateStore(store: StoreProfile): Promise<void>
  listProducts(): Promise<AdminProduct[]>
  saveProduct(product: AdminProduct): Promise<void>
}
