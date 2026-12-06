import { useEffect, useRef, useState } from 'react'
import { animate } from 'animejs'
import SpotlightCard from '../../components/reactbits/SpotlightCard'
import { forget, labels, parseTrackingCode, remember, savedCode, stages, useLiveOrders, type Order } from './orders'

export function OrderTracker() {
  const [code,setCode] = useState(() => location.hash.slice(1) || savedCode())
  const [input,setInput] = useState(code)
  const [invalid,setInvalid] = useState(() => !!code && !parseTrackingCode(code))
  const tracking = parseTrackingCode(code)
  const path = tracking?.kind === 'short' ? '/orders/track/' + tracking.code : tracking ? '/orders/' + tracking.id : ''
  const token = tracking?.kind === 'legacy' ? tracking.token : undefined
  const { data, message } = useLiveOrders<Order>(path, path + '/events', token)
  const matchesOrder = tracking?.kind === 'short' ? data?.short_code === tracking.code : tracking?.id === data?.order_id
  const order = tracking && matchesOrder ? data : undefined
  const trackingRef = tracking?.kind === 'short' ? tracking.code : code.trim()
  const timeline = useRef<HTMLOListElement>(null)
  useEffect(() => {
    if (!order) return
    if (order.status === 'ENTREGADO') forget(trackingRef)
    else remember(trackingRef)
    const current = timeline.current?.querySelector('[aria-current="step"]')
    if (!current || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const motion = animate(current,{ x:[-8,0], opacity:[0.5,1],duration:320 })
    return () => { motion.revert() }
  },[order,trackingRef])
  return <main className="shell tracking"><a href="/">← Volver a la carta</a><h1>Mi pedido</h1>
    <form className="field-stack" onSubmit={event => {
      event.preventDefault()
      const parsed = parseTrackingCode(input)
      setInvalid(!parsed)
      if (!parsed) return
      const value = parsed.kind === 'short' ? parsed.code : input.trim()
      setCode(value)
      history.replaceState(null, '', '#' + value)
    }}>
      <label>Código de seguimiento<input required value={input} onChange={e => { setInput(e.target.value); setInvalid(false) }}
        aria-describedby="tracking-help" aria-invalid={invalid || undefined} autoCapitalize="none" spellCheck={false}/></label>
      <small id="tracking-help">Ingresa el código de 6 caracteres que recibiste, por ejemplo 4K9P2M o TKR-4K9P2M.</small>
      <button>Consultar pedido</button>
    </form>
    {invalid && <p role="alert">Revisa el código e inténtalo de nuevo.</p>}
    <p role="status">{message || (path && !order ? 'Consultando pedido…' : '')}</p>
    {order && <SpotlightCard spotlightColor="#d4ff55" className="tracking-card">
      <h2>{order.mode === 'pickup' ? 'Recojo en tienda' : 'Delivery'}</h2>
      <p aria-live="polite">Estado actual · {labels[order.status]}</p>
      <ol className="timeline" ref={timeline}>{stages(order.mode).map((step,index,all) =>
        <li key={step} data-done={index <= all.indexOf(order.status)} aria-current={step === order.status ? 'step' : undefined}>{labels[step]}</li>)}</ol>
    </SpotlightCard>}
  </main>
}
