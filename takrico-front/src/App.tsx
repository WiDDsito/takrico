import { Register } from './features/admin-session/Register'
import { NewAdmin } from './features/admin-session/NewAdmin'
import { MenuPage } from './pages/CatalogPage'
import { Dashboard } from './pages/AdminPage'
import { Access } from './features/admin-session/Access'
import { Team } from './features/admin-session/Team'
import { AdminGuard } from './features/admin-session/AdminGuard'
import { OrderTracker } from './features/orders/OrderTracker'
export function App() {
  const path = location.pathname.replace(/\/$/, '')
  if (path === '/admin' || path.startsWith('/admin/')) {
    document.title = 'Ta K Rico · Administración'
    if (path === '/admin/register' || path === '/admin/signup') return <Register/>
    const views = {'/admin/login':'login','/admin/invite':'invite','/admin/forgot-password':'forgot','/admin/reset-password':'reset'} as const
    const view = views[path as keyof typeof views]
    if (view) return <Access initial={view}/>
    return <AdminGuard>{path === '/admin/team' ? <Team/> : path === '/admin/users/new' ? <NewAdmin/> : <Dashboard/>}</AdminGuard>
  }
  if (path === '/mi-pedido') {
    document.title = 'Ta K Rico · Mi pedido'
    return <OrderTracker/>
  }
  document.title = 'Ta K Rico · Carta'
  return <MenuPage/>
}
