import { QueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { Menu } from './types'
const cache = new QueryClient()
export const getMenu = () => cache.fetchQuery({ queryKey: ['menu'], queryFn: () => api<Menu>('/menu'), retry: false })
