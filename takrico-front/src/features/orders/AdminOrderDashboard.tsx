import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, can, json } from '../../api/client'
import { money } from '../../shared/format'
import { labels, stages, useLiveOrders, type Order } from './orders'

type AdminOrder = Order & { customer:string; total_cents:number; details:{message:string; address:string; notes:string} }
function CopyButton({ text, label }: { text: string; label: string }) {
  const [status, setStatus] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  async function copy() {
    clearTimeout(timer.current)
    try {
      await navigator.clipboard.writeText(text)
      setStatus('Copiado')
      timer.current = setTimeout(() => setStatus(''), 2000)
    } catch {
      setStatus('No se pudo copiar')
    }
  }

  return <><button type="button" onClick={copy}>{label}</button>
    <span role="status" className={status ? undefined : 'visually-hidden'}>{status}</span></>
}

function ManualOrderForm() {
  const details = useRef<HTMLDetailsElement>(null)
  const summary = useRef<HTMLElement>(null)
  const [mode, setMode] = useState<Order['mode']>('pickup')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [shortCode, setShortCode] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError('')
    const form = event.currentTarget
    const data = new FormData(form)
    const total = String(data.get('total') ?? '').trim()
    const amount = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(total)
    const totalCents = amount ? Number(amount[1] + (amount[2] ?? '').padEnd(2, '0')) : undefined
    if (!Number.isSafeInteger(totalCents)) {
      setError('Ingresa un total válido en soles con hasta dos decimales.')
      return
    }

    setBusy(true)
    try {
      const order = await api<{ order_id: string; short_code: string }>('/admin/orders/manual', json('POST', {
        mode,
        customer: data.get('customer'),
        summary: data.get('summary'),
        total_cents: totalCents,
        ...(mode === 'delivery' && { address: data.get('address') }),
      }))
      form.reset()
      setMode('pickup')
      if (details.current) details.current.open = false
      summary.current?.focus()
      setShortCode(order.short_code)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudo registrar el pedido.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="manual-order">
    <details className="admin-form" ref={details}>
      <summary ref={summary}>Nuevo pedido (WhatsApp)</summary>
      <form className="field-stack" onSubmit={submit}>
        <label>Nombre del cliente<input name="customer" required maxLength={80}/></label>
        <label>Modalidad<select value={mode} onChange={event => setMode(event.target.value === 'delivery' ? 'delivery' : 'pickup')}>
          <option value="pickup">Recojo</option><option value="delivery">Delivery</option>
        </select></label>
        {mode === 'delivery' && <label>Dirección<input name="address" required maxLength={250}/></label>}
        <div>
          <label>Resumen del pedido<textarea name="summary" required rows={3} maxLength={400}
            aria-describedby="manual-summary-example"/></label>
          <small id="manual-summary-example">Ejemplo: 2 hamburguesas, 1 Inca Kola y 1 porción de papas.</small>
        </div>
        <label>Total en soles<input name="total" required inputMode="decimal" maxLength={17} placeholder="Ej. 35,50"/></label>
        <div><button disabled={busy}>{busy ? 'Registrando…' : 'Registrar pedido'}</button></div>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    </details>
    <div className="button-row">
      <span role="status" className={shortCode ? undefined : 'visually-hidden'}>
        {shortCode && <>Pedido registrado. Código <strong>{shortCode}</strong></>}
      </span>
      {shortCode && <CopyButton text={shortCode} label="Copiar código"/>}
    </div>
  </div>
}

function OrderCard({order}:{order:AdminOrder}) {
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const steps = stages(order.mode)
  const next = steps[steps.indexOf(order.status)+1]
  async function advance() {
    setBusy(true); setError('')
    try { await api('/admin/orders/'+order.order_id+'/status',json('PATCH',{status:next})) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'No se pudo actualizar.') }
    finally { setBusy(false) }
  }
  return <article className="order-record"><h3>{order.customer} · {money(order.total_cents)}</h3>
    <small>{order.order_id} · {new Date(order.created_at).toLocaleString('es-PE')}</small>
    <p>{order.mode === 'pickup' ? 'Recojo' : 'Delivery'} · <strong>{labels[order.status]}</strong>
      {order.short_code && <> · Código <strong>{order.short_code}</strong></>}
    </p>
    {order.short_code && <div className="button-row">
      <CopyButton text={order.short_code} label="Copiar código"/>
      <CopyButton label="Copiar seguimiento" text={
        `¡Hola ${order.customer}! Tu pedido está en seguimiento aquí: ${location.origin}/mi-pedido#${order.short_code} (Código: ${order.short_code})`
      }/>
    </div>}
    <details><summary>Detalle del pedido</summary><p className="order-detail">{order.details.message}</p>
      {order.details.address && <p>Dirección · {order.details.address}</p>}{order.details.notes && <p>Indicaciones · {order.details.notes}</p>}</details>
    <div className="stage-toggle" role="group" aria-label="Etapa del pedido">
      {steps.map(stage => <button key={stage} type="button" aria-pressed={order.status === stage}
        aria-label={'Marcar '+labels[stage].toLowerCase()}
        disabled={busy || stage !== next || !can('orders:update_status')} onClick={advance}>
        {labels[stage]}
      </button>)}
    </div>
    {error && <p role="alert">{error}</p>}
  </article>
}
export function AdminOrderDashboard() {
  const [status,setStatus] = useState('active')
  const [mode,setMode] = useState('')
  const [page,setPage] = useState(0)
  const params = new URLSearchParams({page:String(page)})
  if (status) params.set('status',status)
  if (mode) params.set('mode',mode)
  const { data,message } = useLiveOrders<{orders:AdminOrder[];more:boolean}>('/admin/orders?'+params,'/admin/orders/events')
  const emptyMessage = status === 'active' ? 'No hay pedidos activos en este momento.' : 'Sin pedidos para estos filtros.'
  return <section><h2>Pedidos</h2>
    {can('orders:update_status') && <ManualOrderForm/>}
    <div className="button-row">
    <label>Estado <select value={status} onChange={e => {setStatus(e.target.value);setPage(0)}}><option value="active">Activos (pendientes)</option><option value="">Todos</option>
      {Object.entries(labels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    <label>Modalidad <select value={mode} onChange={e => {setMode(e.target.value);setPage(0)}}><option value="">Todas</option>
      <option value="pickup">Recojo</option><option value="delivery">Delivery</option></select></label></div>
    <p role="status">{message || (!data ? 'Cargando pedidos…' : !data.orders.length ? emptyMessage : '')}</p>
    {data?.orders.map(order => <OrderCard key={order.order_id} order={order}/>)}
    {(page>0 || data?.more) && <div className="button-row"><button disabled={!page} onClick={() => setPage(page-1)}>Anterior</button>
      <button disabled={!data?.more} onClick={() => setPage(page+1)}>Siguiente</button></div>}
  </section>
}
