import { useEffect, useRef, useState } from 'react'
import { animate } from 'animejs'
import SpotlightCard from '../../components/reactbits/SpotlightCard'
import { codePattern, labels, remember, savedCode, stages, useLiveOrders, type Order } from './orders'

export function OrderTracker() {
  const [code,setCode] = useState(() => location.hash.slice(1) || savedCode())
  const [input,setInput] = useState(code)
  const [invalid,setInvalid] = useState(false)
  const [id,token] = code.split('.')
  const path = codePattern.test(code) ? '/orders/'+id : ''
  const { data:order,message } = useLiveOrders<Order>(path,path+'/events',token)
  const timeline = useRef<HTMLOListElement>(null)
  useEffect(() => {
    if (!order) return
    remember(code)
    const current = timeline.current?.querySelector('[aria-current="step"]')
    if (!current || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const motion = animate(current,{ x:[-8,0], opacity:[0.5,1],duration:320 })
    return () => { motion.revert() }
  },[order,code])
  return <main className="shell tracking"><a href="/">← Volver a la carta</a><h1>Mi pedido</h1>
    <form className="field-stack" onSubmit={event => {
      event.preventDefault()
      const value=input.trim()
      setInvalid(!codePattern.test(value))
      if (codePattern.test(value)) { setCode(value); history.replaceState(null,'','#'+value) }
    }}>
      <label>Código de seguimiento<input required value={input} onChange={e => setInput(e.target.value)} autoCapitalize="none" spellCheck={false}/></label>
      <button>Consultar pedido</button>
    </form>
    {invalid && <p role="alert">Pega el código completo que recibiste al hacer tu pedido.</p>}
    <p role="status">{message || (path && !order ? 'Consultando pedido…' : '')}</p>
    {order && <SpotlightCard spotlightColor="#d4ff55" className="tracking-card">
      <h2>{order.mode === 'pickup' ? 'Recojo en tienda' : 'Delivery'}</h2>
      <p aria-live="polite">Estado actual · {labels[order.status]}</p>
      <ol className="timeline" ref={timeline}>{stages(order.mode).map((step,index,all) =>
        <li key={step} data-done={index <= all.indexOf(order.status)} aria-current={step === order.status ? 'step' : undefined}>{labels[step]}</li>)}</ol>
    </SpotlightCard>}
  </main>
}
