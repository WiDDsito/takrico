import { api, json } from '../../api/client'
import type { Store } from './types'
export const getStore = () => api<Store>('/store')
export const getAdminStore = () => api<Store>('/admin/store')
export const updateStore = (store: Store) => api('/admin/store', json('PUT', store))
