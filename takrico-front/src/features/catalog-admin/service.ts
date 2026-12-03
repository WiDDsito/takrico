import { api, json } from '../../api/client'
import type { AdminProduct } from './types'
export const listProducts = () => api<{ products: AdminProduct[] }>('/admin/products')
export const updateProduct = ({ id, ...fields }: AdminProduct) =>
  api('/admin/products/' + encodeURIComponent(id), json('PUT', fields))
