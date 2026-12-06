import { useEffect, useState } from 'react'
import { ApiError } from '../api/client'
import { money, slug } from '../shared/format'
import type { Store } from '../features/store/types'
import { menuCategories } from '../features/catalog/categories'
import { CategoryFilters } from '../features/catalog/CategoryFilters'
import type { AdminProduct } from '../features/catalog-admin/types'
import { getAdminStore, updateStore } from '../features/store/service'
import { listProducts, updateProduct } from '../features/catalog-admin/service'
import { logout as endSession } from '../features/admin-session/service'
import { AdminOrderDashboard } from '../features/orders/AdminOrderDashboard'
import { SalesDashboard } from '../features/orders/SalesDashboard'
import { StoreForm } from '../features/store/StoreForm'
import { ProductForm } from '../features/catalog-admin/ProductForm'
const newProduct: AdminProduct = {
  id: '', name: '', category: '', description: null, imageUrl: null, isAvailable: true,
  presentations: [{ id: 'unica', label: null, priceCents: 0 }], sauces: [],
}

function describeProductChanges(previous: AdminProduct | undefined, next: AdminProduct): string {
  if (!previous) return `Producto "${next.name}" creado.`
  const changes = [
    previous.name !== next.name && 'nombre',
    previous.category !== next.category && 'categoría',
    (previous.description ?? '') !== (next.description ?? '') && 'descripción',
    (previous.imageUrl ?? '') !== (next.imageUrl ?? '') && 'foto',
    previous.isAvailable !== next.isAvailable && (next.isAvailable ? 'visible en carta' : 'oculto en carta'),
    JSON.stringify(previous.presentations) !== JSON.stringify(next.presentations) && 'precios/presentaciones',
    JSON.stringify(previous.sauces) !== JSON.stringify(next.sauces) && 'cremas',
  ].filter(Boolean)
  return changes.length ? `"${next.name}" guardado (${changes.join(', ')}).` : `"${next.name}" guardado sin cambios.`
}

function describeStoreChanges(previous: Store, next: Store): string {
  const changes = [
    previous.isOpen !== next.isOpen && (next.isOpen ? 'local abierto' : 'local cerrado'),
    (previous.opensAt !== next.opensAt || previous.closesAt !== next.closesAt) && 'horario',
    previous.whatsappPhone !== next.whatsappPhone && 'WhatsApp',
    previous.locationUrl !== next.locationUrl && 'ubicación',
    previous.menuText !== next.menuText && 'texto de carta',
    previous.menuImageUrl !== next.menuImageUrl && 'imagen de carta',
  ].filter(Boolean)
  return changes.length ? `Datos del local guardados (${changes.join(', ')}).` : 'Datos del local guardados.'
}

export function Dashboard() {
  const [session, setSession] = useState<'pending' | 'anonymous' | 'ready' | 'disabled' | 'error'>('pending')
  const [store, setStore] = useState<Store>()
  const [products, setProducts] = useState<AdminProduct[]>([])
  const [active, setActive] = useState<AdminProduct>()
  const [view, setView] = useState<'orders' | 'sales' | 'products' | 'store'>('orders')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [toast, setToast] = useState<{ message: string } | null>(null)
  const [fading, setFading] = useState(false)
  const [error, setError] = useState('')

  async function load() {
    const [local, catalog] = await Promise.all([getAdminStore(), listProducts()])
    setStore(local)
    setProducts(catalog.products)
    setCategory(current => catalog.products.some(product => product.category === current) ? current : '')
    setSession('ready')
    setError('')
    return catalog.products
  }

  async function checkSession() {
    setSession('pending')
    try {
      await load()
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) location.replace('/admin/login')
      else if (failure instanceof ApiError && failure.status === 404) setSession('disabled')
      else setSession('error')
    }
  }

  useEffect(() => { void checkSession() }, [])

  useEffect(() => {
    if (!toast) return
    const fadeTimer = setTimeout(() => setFading(true), 4600)
    const clearTimer = setTimeout(() => setToast(null), 5000)
    return () => {
      clearTimeout(fadeTimer)
      clearTimeout(clearTimer)
    }
  }, [toast])

  function notify(message: string) {
    setFading(false)
    setToast({ message })
  }

  function report(failure: unknown) {
    if (failure instanceof ApiError && failure.status === 401) location.replace('/admin/login')
    setToast(null)
    setError(failure instanceof Error ? failure.message : 'Ocurrió un error. Vuelve a intentar.')
  }

  async function saveProduct(product: AdminProduct) {
    const previous = products.find(item => item.id === product.id)
    await updateProduct(product)
    const updated = await load()
    setActive(undefined)
    notify(describeProductChanges(previous, updated.find(item => item.id === product.id) ?? product))
  }

  async function saveStore(value: Store) {
    const previous = store
    await updateStore(value)
    const updated = await getAdminStore()
    setStore(updated)
    setError('')
    notify(previous ? describeStoreChanges(previous, updated) : 'Datos del local guardados.')
  }

  async function logout() {
    try {
      await endSession()
      setActive(undefined)
      setProducts([])
      setStore(undefined)
      location.replace('/admin/login')
    } catch (failure) {
      report(failure)
    }
  }

  if (session === 'pending') return <main className="shell" role="status">Comprobando sesión…</main>
  if (session === 'error') return <main className="shell"><p role="alert">El dashboard no está disponible.</p><button onClick={() => void checkSession()}>Reintentar</button></main>
  if (session !== 'ready' || !store) return <main className="shell">Panel no disponible.</main>

  const productCategories = [...new Set(products.map(product => product.category))]
  const categories = [
    ...menuCategories.filter(option => productCategories.includes(option)),
    ...productCategories.filter(option => !menuCategories.includes(option)).sort((a, b) => a.localeCompare(b, 'es')),
  ]
  const search = slug(query)
  const filtered = products.filter(product =>
    (!category || product.category === category) &&
    (!search || slug(product.name + ' ' + product.category).includes(search)),
  )
  return <>
    <header className="site-header"><div className="shell topbar"><a className="wordmark" href="/">Ta K Rico<span>.</span></a>
      <div className="button-row"><a href="/">Ver carta ↗</a><button type="button" onClick={() => void logout()}>Cerrar sesión</button></div>
    </div></header>
    <main className="shell admin">
      <h1>Administración<span>.</span></h1>
      <nav className="admin-nav" aria-label="Secciones del dashboard">
        <a href="/admin/team">Invitaciones</a>
        <a href="/admin/users/new">Crear administrador</a>
        <button type="button" aria-pressed={view === 'orders'} onClick={() => setView('orders')}>Pedidos</button>
        <button type="button" aria-pressed={view === 'sales'} onClick={() => { setView('sales'); setToast(null); setError('') }}>Ventas</button>
        <button type="button" aria-pressed={view === 'products'} onClick={() => { setView('products'); setToast(null); setError('') }}>Productos</button>
        <button type="button" aria-pressed={view === 'store'} onClick={() => { setView('store'); setToast(null); setError('') }}>Datos del local</button>
      </nav>
      <div aria-live="polite">{toast && <p className="message admin-toast" data-fading={fading}>{toast.message}</p>}</div>
      {error && <p className="error" role="alert">{error}</p>}
      {view === 'orders' ? <AdminOrderDashboard /> : view === 'sales' ? <SalesDashboard /> : view === 'store' ? <StoreForm value={store} onSave={saveStore} onError={report} /> :
        <div className="admin-layout">
          {active && <ProductForm key={active.id || 'new'} value={active} categories={categories} onSave={saveProduct} onError={report} />}
          <section className="admin-list" aria-label="Productos existentes">
            <div className="list-tools"><label><span className="visually-hidden">Buscar producto</span><input type="search"
              value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar producto" /></label>
              <button className="primary" type="button" onClick={() => { setActive(newProduct); setError('') }}>Nuevo producto</button>
              {active && <button type="button" onClick={() => setActive(undefined)}>Cerrar edición</button>}
            </div>
            {categories.length > 0 && <CategoryFilters categories={categories} selected={category} onSelect={setCategory} showAll />}
            {!filtered.length && <p role="status">{products.length
              ? 'No hay productos que coincidan con los filtros.'
              : 'Todavía no hay productos.'}</p>}
            <ul>{filtered.map((product) => <li key={product.id}>
              <div>{product.imageUrl && <img src={product.imageUrl} alt="" loading="lazy" />}
                <div><strong>{product.name}</strong><small>{product.category} · {product.isAvailable ? 'Visible' : 'Oculto'}</small>
                  {product.presentations.length > 0 && <small>{money(Math.min(...product.presentations.map(({ priceCents }) => priceCents)))}</small>}</div></div>
              <button type="button" aria-label={'Editar ' + product.name} onClick={() => {
                setActive(product); setError(''); setToast(null); window.scrollTo({ top: 0, behavior: 'instant' })
              }}>Editar</button>
            </li>)}</ul>
          </section>
        </div>}
    </main>
  </>
}
