import type { Product } from '../catalog/types'
export type AdminProduct = Product & { isAvailable: boolean }
