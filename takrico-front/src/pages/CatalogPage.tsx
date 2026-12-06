import { BurgerMark } from '../components/BurgerMark'
import { Drawer } from 'vaul'
import { useMenuMotion } from '../features/catalog/useMenuMotion'
import { defaultOpening, defaultClosing, displayHour } from '../features/store/hours'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, json } from '../api/client'
import { money, whatsapp } from '../shared/format'
import { getMenu } from '../features/catalog/service'
import { getStore } from '../features/store/service'
import { remember } from '../features/orders/orders'
import { useCart } from '../features/pickup/useCart'
import { categoriesWithoutAddons, categoryLabel, menuCategories, orderedCategories } from '../features/catalog/categories'
import { CategoryFilters } from '../features/catalog/CategoryFilters'
import { ProductEntry } from '../features/catalog/ProductEntry'
import { Hero, Featured } from '../features/catalog/Showcase'
import referenceMenu from '../features/catalog/menuSeed.json'
import type { Store } from '../features/store/types'
import type { Menu } from '../features/catalog/types'
import type { Item, Payment } from '../features/pickup/types'
const payments: { id: Payment; label: string }[] = [
  { id: 'in_store', label: 'Al recoger' }, { id: 'yape', label: 'Yape' }, { id: 'plin', label: 'Plin' },
]

function searchText(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

function itemUnitPrice(item: Item) {
  return item.expectedPriceCents + (item.addons ?? []).reduce((sum, addon) => sum + addon.expectedPriceCents, 0)
}

export function MenuPage() {
  const revealInterface = useCallback(() => setReady(true), [])
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [ready, setReady] = useState(false)
  const [store, setStore] = useState<Store>()
  const [menu, setMenu] = useState<Menu>()
  const [selectedCategory, setCategory] = useState(menuCategories[0])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const [items, setItems] = useCart()
  useEffect(() => { if (!items.length) setDrawerOpen(false) }, [items.length])
  const [delivery, setDelivery] = useState(false)
  const [payment, setPayment] = useState<Payment>('in_store')
  const form = useRef<HTMLFormElement>(null)
  const [error, setError] = useState('')
  const [checkoutError, setCheckoutError] = useState('')
  const [notice, setNotice] = useState('')
  const pending = useRef({ fingerprint:'', id:'' })
  const [receipt,setReceipt] = useState<{code:string; shortCode?:string|null; whatsappUrl:string}>()
  const [busy, setBusy] = useState(false)

  async function load() {
    setError('')
    try {
      const [latest, profile] = await Promise.all([getMenu(), getStore()])
      setMenu(latest)
      setStore(profile)
      return latest
    } catch {
      setMenu({ currency: 'PEN', products: referenceMenu, isOpen: false })
      setStore(undefined)
      setError('Carta de referencia. Conecta con el local para confirmar disponibilidad.')
    }
  }

  useEffect(() => { void load() }, [])

  const products = menu?.products ?? []
  const visibleCategories = orderedCategories(products)
  const category = visibleCategories.includes(selectedCategory) ? selectedCategory : visibleCategories[0] ?? ''
  const extras = products.filter(product => product.category === 'Adicionales')
  const term = searchText(query.trim())
  const matches = products.filter(product => {
    if (!term) return product.category === category
    const fields = [product.name, product.category, categoryLabel(product.category), product.description ?? '']
    return searchText(fields.join(' ')).includes(term)
  })
  useMenuMotion(category, query, products.length)
  const total = items.reduce((sum, item) => sum + itemUnitPrice(item) * item.quantity, 0)
  const quantity = items.reduce((sum, item) => sum + item.quantity, 0)

  function add(lines: Item[], options?: { keepOpen?: boolean }) {
    if (busy) return false
    if (items.length + lines.length > 20) {
      setNotice('Puedes agregar hasta 20 opciones distintas por pedido.')
      return false
    }
    setItems((current) => [...current, ...lines])
    if (!options?.keepOpen) setSelected('')
    setCheckoutError('')
    setNotice(options?.keepOpen ? 'Unidad agregada. Configura la siguiente.' : 'Agregado a tu pedido.')
    return true
  }

  function changeQuantity(index: number, delta: number) {
    setItems(current => current.flatMap((line, position) => {
      if (position !== index) return [line]
      const quantity = Math.min(20, line.quantity + delta)
      return quantity > 0 ? [{ ...line, quantity }] : []
    }))
  }

  async function prepare(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !items.length) return
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name') ?? '').trim()
    const address = String(data.get('address') ?? '').trim()
    if (!name || (delivery && !address)) {
      setCheckoutError('Completa el nombre y los datos de entrega.'); return
    }
    setBusy(true)
    setCheckoutError('')
    try {
      const payload = { customer:name, address, notes:String(data.get('notes') ?? ''), mode:delivery ? 'delivery' : 'pickup', paymentMethod:payment, items }
      const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload)))
      const fingerprint = Array.from(new Uint8Array(bytes),b => b.toString(16).padStart(2,'0')).join('')
      if (pending.current.fingerprint !== fingerprint) {
        let id = crypto.randomUUID() as string
        try {
          const prior = JSON.parse(sessionStorage.getItem('takrico.pending') || 'null')
          if (prior?.fingerprint === fingerprint) id = prior.id
          sessionStorage.setItem('takrico.pending',JSON.stringify({fingerprint,id}))
        } catch { /* Retain the request key in memory when storage is unavailable. */ }
        pending.current = {fingerprint,id}
      }
      const result = await api<{order_id:string; short_code?:string|null; tracking_token:string; message:string; whatsappPhone:string; payment:{phone:string;holder:string|null}|null}>(
        '/orders',json('POST',{ ...payload,request_id:pending.current.id }))
      const code = result.short_code ?? (result.order_id + '.' + result.tracking_token)
      remember(code)
      const message = [result.message, 'Nombre: '+name, address && 'Dirección: '+address, payload.notes,
        result.payment && 'Transferencia: '+result.payment.phone+' '+(result.payment.holder ?? ''),
        'Pedido: '+result.order_id, result.short_code && 'Código: '+result.short_code,
        'Seguimiento: '+location.origin+'/mi-pedido#'+code].filter(Boolean).join('\n')
      const whatsappUrl = whatsapp(result.whatsappPhone)+'?text='+encodeURIComponent(message)
      setReceipt({code,shortCode:result.short_code,whatsappUrl})
      setItems([])
      pending.current = {fingerprint:'',id:''}
      try { sessionStorage.removeItem('takrico.pending') } catch { /* The order is already recorded. */ }
      window.location.assign(whatsappUrl)
    } catch (failure) {
      setCheckoutError(failure instanceof Error ? failure.message : 'No pudimos preparar el pedido.')
      if (failure instanceof ApiError && ['MENU_CHANGED', 'STORE_CLOSED'].includes(failure.code)) {
        const latest = await load()
        if (latest && failure.code === 'MENU_CHANGED') {
          setItems((current) => current.flatMap((item) => {
            const product = latest.products.find(({ id }) => id === item.productId)
            const size = product?.presentations.find(({ id }) => id === item.presentationId)
            if (!product || !size) return []
            const addons = categoriesWithoutAddons.has(product.category) ? undefined : item.addons?.flatMap(addon => {
              const extra = latest.products.find(p => p.id === addon.productId && p.category === 'Adicionales')
              const option = extra?.presentations.find(p => p.id === addon.presentationId)
              return option ? [{ ...addon, expectedPriceCents: option.priceCents }] : []
            })
            return [{ ...item, addons, expectedPriceCents: size.priceCents,
              sauces: item.sauces.filter(sauce => product.sauces.includes(sauce)) }]
          }))
          setCheckoutError('Actualizamos tu carrito con la carta vigente. Revisa los productos, precios y adicionales antes de volver a enviar.')
        }
      }
    } finally {
      setBusy(false)
    }
  }

  return <Drawer.Root open={drawerOpen} onOpenChange={setDrawerOpen} shouldScaleBackground><div data-vaul-drawer-wrapper="" className="catalog-frame" data-ready={ready}>
    <header className="site-header" inert={!ready}><div className="shell topbar">
      <a className="wordmark" href="/">Ta K Rico<span>.</span></a>

      <a href="/mi-pedido">Mi pedido</a>
      {store && <a href={store.locationUrl} target="_blank" rel="noreferrer">Cómo llegar ↗</a>}
    </div></header>
    <main className="public-menu">
      <Hero store={store} onAnimationComplete={revealInterface} />
      {receipt && <section className="shell"><h2>Pedido recibido</h2>
        {receipt.shortCode && <p>Código de seguimiento <strong>{receipt.shortCode}</strong></p>}
        <a href={'/mi-pedido#'+receipt.code}>Seguir mi pedido</a> · <a href={receipt.whatsappUrl}>Abrir WhatsApp</a></section>}
      {ready && <div className="catalog-content">
      <Featured products={products} choose={(p) => {
        setQuery('')
        setCategory(p.category)
        setSelected(p.id)
        const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
        requestAnimationFrame(() => document.getElementById(p.id)?.scrollIntoView({ behavior, block: 'nearest' }))
      }} />
      <section id="carta" className="paper"><div className="shell">
      <h2 className="menu-title">La carta</h2>
      {!items.length && checkoutError && <p className="message" role="alert">{checkoutError}</p>}
      {store?.menuImageUrl && <img className="local-photo" src={store.menuImageUrl} alt="Carta del local" loading="lazy" />}
      {error && <div role="alert" className="message">{error} <button onClick={() => void load()}>Reintentar</button></div>}
      {
        !menu ? <p role="status">Cargando carta…</p> : <div className="ordering">
          <section aria-label="Productos de la carta">
            <div className="menu-toolbar">
              <label className="search"><span className="visually-hidden">Buscar en la carta</span>
                <input value={query} placeholder="Buscar en la carta" type="search" onChange={(event) => setQuery(event.target.value)} />
              </label>
              <CategoryFilters categories={visibleCategories} selected={category} onSelect={setCategory} />
            </div>
            {!matches.length && <p>No encontramos productos{query ? ' para esa búsqueda' : ''}.</p>}
            {visibleCategories.map((group) => {
              const filtered = matches.filter((product) => product.category === group)
              return filtered.length ? <section className="menu-group" key={group}>
                <h2>{categoryLabel(group)}</h2>
                {filtered.map((product) => <ProductEntry key={product.id} product={product} open={true}
                  selected={selected === product.id} select={() => setSelected(selected === product.id ? '' : product.id)} add={add} extras={categoriesWithoutAddons.has(product.category) ? [] : extras} />)}
              </section> : null
            })}
          </section>
          <Drawer.Portal><Drawer.Overlay className="sheet-overlay"/><Drawer.Content className="order-sheet" aria-describedby={undefined}>
            <div className="sheet-grip" aria-hidden="true"/><header className="sheet-heading"><Drawer.Title asChild><h2><BurgerMark className="sheet-burger" />Tu pedido</h2></Drawer.Title>
            <Drawer.Close asChild><button aria-label="Cerrar pedido">×</button></Drawer.Close></header>
            <div className="sheet-body"><aside id="pedido" className="basket">
            {!items.length ? <p>Agrega un producto de la carta.</p> : <>
              <ul>{items.map((item, index) => {
                const product = products.find(({ id }) => id === item.productId)
                const size = product?.presentations.find(({ id }) => id === item.presentationId)
                const addons = (item.addons ?? []).map(addon =>
                  products.find(product => product.id === addon.productId)?.name ?? addon.productId)
                return <li className="order-line" key={index}>
                  <strong>{product?.name ?? 'Producto'}</strong>
                  <div className="stepper"><button type="button" disabled={busy} aria-label={'Disminuir ' + product?.name} onClick={() => changeQuantity(index, -1)}>−</button>
                    <output>{item.quantity}</output><button type="button" disabled={busy || item.quantity >= 20} aria-label={'Aumentar ' + product?.name} onClick={() => changeQuantity(index, 1)}>+</button></div>
                  <div className="line-price">{money(itemUnitPrice(item) * item.quantity)}
                    {size?.label && <small>{size.label}</small>}
                    {item.sauces.length > 0 && <small>{item.sauces.join(', ')}</small>}
                    {addons.length > 0 && <small>+ {addons.join(', ')}</small>}
                    {item.note && <small>Nota: {item.note}</small>}
                  </div>
                </li>
              })}</ul>
              <div className="total"><span>Total a pagar</span><strong>{money(total)}</strong></div>
              <form ref={form} className="field-stack" onSubmit={prepare}>
                <h3>Datos del cliente</h3>
                <label>Nombre<input name="name" autoComplete="name" required maxLength={80}/></label>
                <fieldset className="choices" disabled={busy}><legend>Modalidad de entrega</legend>
                  {[false, true].map(mode => <button type="button" key={String(mode)} aria-pressed={mode === delivery}
                    onClick={() => { setDelivery(mode); setCheckoutError(''); if (mode && payment === 'in_store') setPayment('yape') }}>
                    {mode ? 'Delivery' : 'Recojo'}</button>)}</fieldset>
                {delivery && <label>Dirección exacta y referencia<input name="address" required maxLength={250} autoComplete="street-address"/></label>}
                <fieldset className="choices" disabled={busy}><legend>Forma de pago</legend>
                  {payments.filter(p => !delivery || p.id !== 'in_store').map(p => <button key={p.id} type="button"
                    aria-pressed={payment === p.id} onClick={() => setPayment(p.id)}>{p.label}</button>)}</fieldset>
                <label>Indicaciones adicionales<textarea name="notes" maxLength={400} placeholder="Ej. sin ensalada"/></label>
                {checkoutError && <p role="alert">{checkoutError}</p>}
                <button className="primary full" disabled={busy}>Enviar pedido por WhatsApp</button>
              </form>
            </>}
            <button type="button" disabled={busy} className="cancel-order full" onClick={() => {
              form.current?.reset(); setItems([]); setDelivery(false); setPayment('in_store'); setCheckoutError(''); setDrawerOpen(false)
            }}>Cancelar pedido</button>
          </aside></div></Drawer.Content></Drawer.Portal>

        </div>}
      <p className="visually-hidden" role="status">{notice}</p>
      </div></section>
      {menu && <section className="condiments shell"><h2>Cremas y adicionales</h2><p>{[...new Set(products.flatMap(p => p.sauces))].join(" · ")}</p><div className="extra-list">{products.filter(p => p.category === "Adicionales").map(p => <span key={p.id}>{p.name} <strong>{money(p.presentations[0].priceCents)}</strong></span>)}</div></section>}
      <footer className="contact visit"><div className="shell"><h2>Visítanos</h2>
        <div className="visit-grid"><article><h3>Dirección</h3><p>Av. Venezuela 949, Bellavista 07001</p></article>
        <article><h3>Horario</h3><p>Lunes a domingo</p><strong>{displayHour(store?.opensAt ?? defaultOpening)} – {displayHour(store?.closesAt ?? defaultClosing)}</strong></article>
        <article><h3>Pedidos por WhatsApp</h3><p>Delivery o recojo en tienda</p><a href={whatsapp(store?.whatsappPhone || '+51991540729')}>{store?.whatsappPhone || '+51 991 540 729'} ↗</a></article>
        <article className="visit-map"><h3>Encuéntranos aquí</h3><iframe title="Mapa de Av. Venezuela 949, Bellavista" loading="lazy" src="https://maps.google.com/maps?q=Av.+Venezuela+949,+Bellavista,+Callao,+Peru&amp;output=embed" /><a target="_blank" rel="noreferrer" href={store?.locationUrl || 'https://www.google.com/maps/search/?api=1&query=Av.+Venezuela+949,+Bellavista,+Callao'}>Cómo llegar ↗</a></article></div>
      </div></footer></div>}
    </main></div>
    {ready && <Drawer.Trigger asChild><button className="cart-launch order-bar" data-visible={items.length > 0}
      disabled={!items.length} aria-hidden={!items.length} aria-label={'Mi pedido, '+quantity+' unidades'}>
      <span>{quantity} {quantity === 1 ? 'producto' : 'productos'} · {money(total)}</span><strong>Mi pedido →</strong>
    </button></Drawer.Trigger>}</Drawer.Root>
}
