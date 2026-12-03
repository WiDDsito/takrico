import { useState } from 'react'
import { api, can, json } from '../../api/client'
import { money } from '../../shared/format'
import { labels, stages, useLiveOrders, type Order } from './orders'

type AdminOrder = Order & { customer:string; total_cents:number; details:{message:string; address:string; notes:string} }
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
    <p>{order.mode === 'pickup' ? 'Recojo' : 'Delivery'} · <strong>{labels[order.status]}</strong></p>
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
  const [status,setStatus] = useState('')
  const [mode,setMode] = useState('')
  const [page,setPage] = useState(0)
  const params = new URLSearchParams({page:String(page)})
  if (status) params.set('status',status)
  if (mode) params.set('mode',mode)
  const { data,message } = useLiveOrders<{orders:AdminOrder[];more:boolean}>('/admin/orders?'+params,'/admin/orders/events')
  return <section><h2>Pedidos</h2><div className="button-row">
    <label>Estado <select value={status} onChange={e => {setStatus(e.target.value);setPage(0)}}><option value="">Todos</option>
      {Object.entries(labels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    <label>Modalidad <select value={mode} onChange={e => {setMode(e.target.value);setPage(0)}}><option value="">Todas</option>
      <option value="pickup">Recojo</option><option value="delivery">Delivery</option></select></label></div>
    <p role="status">{message || (!data ? 'Cargando pedidos…' : !data.orders.length ? 'Sin pedidos para estos filtros.' : '')}</p>
    {data?.orders.map(order => <OrderCard key={order.order_id} order={order}/>)}
    {(page>0 || data?.more) && <div className="button-row"><button disabled={!page} onClick={() => setPage(page-1)}>Anterior</button>
      <button disabled={!data?.more} onClick={() => setPage(page+1)}>Siguiente</button></div>}
  </section>
}
