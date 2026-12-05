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
import { StoreForm } from '../features/store/StoreForm'
import { ProductForm } from '../features/catalog-admin/ProductForm'
const newProduct: AdminProduct = {
  id: '', name: '', category: '', description: null, imageUrl: null, isAvailable: true,
  presentations: [{ id: 'unica', label: null, priceCents: 0 }], sauces: [],
}

export function Dashboard() {
  const [session, setSession] = useState<'pending' | 'anonymous' | 'ready' | 'disabled' | 'error'>('pending')
  const [store, setStore] = useState<Store>()
  const [products, setProducts] = useState<AdminProduct[]>([])
  const [active, setActive] = useState<AdminProduct>()
  const [view, setView] = useState<'orders' | 'products' | 'store'>('orders')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  async function load() {
    const [local, catalog] = await Promise.all([getAdminStore(), listProducts()])
    setStore(local)
    setProducts(catalog.products)
    setCategory(current => catalog.products.some(product => product.category === current) ? current : '')
    setSession('ready')
    setError('')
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

  function report(failure: unknown) {
    if (failure instanceof ApiError && failure.status === 401) location.replace('/admin/login')
    setStatus('')
    setError(failure instanceof Error ? failure.message : 'Ocurrió un error. Vuelve a intentar.')
  }

  async function saveProduct(product: AdminProduct) {
    await updateProduct(product)
    await load()
    setActive(undefined)
    setStatus('Producto guardado.')
  }

  async function saveStore(value: Store) {
    await updateStore(value)
    setStore(value)
    setError('')
    setStatus('Datos del local guardados.')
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
        <button type="button" aria-pressed={view === 'products'} onClick={() => { setView('products'); setStatus(''); setError('') }}>Productos</button>
        <button type="button" aria-pressed={view === 'store'} onClick={() => { setView('store'); setStatus(''); setError('') }}>Datos del local</button>
      </nav>
      <div aria-live="polite">{status && <p className="message">{status}</p>}</div>
      {error && <p className="error" role="alert">{error}</p>}
      {view === 'orders' ? <AdminOrderDashboard /> : view === 'store' ? <StoreForm value={store} onSave={saveStore} onError={report} /> :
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
                setActive(product); setError(''); setStatus(''); window.scrollTo({ top: 0, behavior: 'instant' })
              }}>Editar</button>
            </li>)}</ul>
          </section>
        </div>}
    </main>
  </>
}
