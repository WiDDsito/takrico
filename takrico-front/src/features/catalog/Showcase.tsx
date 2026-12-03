import { BurgerMark } from '../../components/BurgerMark'
import SpotlightCard from '../../components/reactbits/SpotlightCard'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isOpenInLima } from '../store/hours'
import { ArrowDown, ArrowUpRight } from 'lucide-react'
import { money, whatsapp } from '../../shared/format'
import type { Store } from '../store/types'
import type { Product } from './types'

export function Hero({ store, onAnimationComplete }: { store?: Store; onAnimationComplete: () => void }) {
  const [phase, setPhase] = useState<'background' | 'burger' | 'ready'>('background')
  const background = useRef<HTMLImageElement>(null)
  useEffect(() => {
    let active = true
    let frame = 0
    const image = background.current!
    const begin = async () => {
      try { await image.decode() } catch { /* Use the dark backdrop if the image is unavailable. */ }
      if (active) frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => setPhase('burger'))
      })
    }
    void begin()
    return () => { active = false; cancelAnimationFrame(frame) }
  }, [])
  const lockup = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (phase !== 'burger' || !lockup.current) return
    const logo = lockup.current
    const burger = logo.querySelector('svg')!
    const lettering = logo.querySelector('h1')!
    const icon = burger.getBoundingClientRect()
    const text = lettering.getBoundingClientRect()
    const centerY = innerHeight / 2 - (icon.top + icon.height / 2)
    const atCenter = (left: number) => 'translate(' + left + 'px,' + centerY + 'px)'
    const alone = atCenter(innerWidth / 2 - (icon.left + icon.width / 2))
    const together = atCenter(innerWidth / 2 - (icon.left + text.right) / 2)
    const animations: Animation[] = []
    const play = (target: Element, frames: Keyframe[], options: KeyframeAnimationOptions) => {
      const animation = target.animate(frames, { fill: 'both', easing: 'ease-in-out', ...options })
      animations.push(animation)
      return animation
    }
    const finish = () => { setPhase('ready'); onAnimationComplete() }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return }
    const draw = [{ strokeDashoffset: '1' }, { strokeDashoffset: '0' }]
    burger.querySelectorAll('path').forEach(path => play(path, draw, { duration: 2300 }))
    lettering.querySelectorAll('path').forEach((path, index) =>
      play(path, draw, { delay: 2300 + index * 200, duration: 800 }))
    play(logo, [{ transform: alone }, { transform: together }], { delay: 2300, duration: 2000 })
    // Apply the final translation only after the centered assembly has finished.
    const settle = play(logo, [{ transform: together }, { transform: 'none' }],
      { delay: 4300, duration: 850, fill: 'forwards' })
    settle.onfinish = finish
    return () => { settle.onfinish = null; animations.forEach(animation => animation.cancel()) }
  }, [phase, onAnimationComplete])
  const [open, setOpen] = useState(() => isOpenInLima(store?.opensAt, store?.closesAt))
  useEffect(() => {
    const refresh = () => setOpen(isOpenInLima(store?.opensAt, store?.closesAt))
    refresh()
    const timer = window.setInterval(refresh, 1000)
    return () => clearInterval(timer)
  }, [store?.opensAt, store?.closesAt])
  return <section className="night" data-phase={phase}><img className="night-photo" ref={background} src="/images/takrico-hero-image.webp" alt="" fetchPriority="high" /><div className="shell"><div className="neon-lockup" ref={lockup}>
    {phase !== 'background' && <BurgerMark className="neon" />}
    {phase !== 'background' && <h1 aria-label="Ta K Rico"><svg viewBox="0 0 390 105" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
      {['M6 18H65 M36 18V86','M111 49C85 32 64 60 74 80S109 86 111 53V86','M142 18V86 M188 18L145 56L193 86','M218 86V18H239C272 18 273 53 239 54H219L263 86','M278 49V86 M278 29v1','M324 50C291 32 284 100 325 83','M357 45C329 45 331 89 355 88S382 45 357 45Z'].map(d =>
        <path key={d} d={d} pathLength="1"/>)}
    </svg></h1>}</div>
    <div className="after-neon" inert={phase !== 'ready'}><p className="tagline">El verdadero <span>bajón nocturno</span></p>
    <p className={'hours-state '+(open ? 'on' : 'off')} role="status"><i/>{open ? 'Local abierto' : 'Local cerrado'}</p>
    {store?.menuText && <p className="menu-text">{store.menuText}</p>}
    <div className="hero-actions"><a className="order-link" href="#carta">Armar pedido <ArrowDown size={18}/></a>
      {store && <a href={whatsapp(store.whatsappPhone)}>Consultar delivery <ArrowUpRight size={16}/></a>}</div>
    </div></div></section>
}
const featuredIds = ['ta-k-salchi', 'ta-k-burguer', 'enchilada-especial', 'pollo-crujiente-papas']
export function Featured({ products, choose }: {products: Product[]; choose: (p: Product) => void}) {
  const picks = featuredIds.flatMap(id => products.filter(p => p.id === id))
  if (!picks.length) return null
  return <section className="specials"><div className="shell"><h2>Los pesos pesados</h2>
    <div className="special-grid">{picks.map(p => <SpotlightCard key={p.id} spotlightColor="#f59e0b" intensity={0.22}>
      <button onClick={() => choose(p)}>
      <small>{p.category}</small><strong>{p.name}</strong><span>{money(Math.min(...p.presentations.map(s => s.priceCents)))} <ArrowUpRight size={16}/></span>
    </button></SpotlightCard>)}</div></div></section>
}
