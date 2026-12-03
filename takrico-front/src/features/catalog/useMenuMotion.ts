import { useEffect } from 'react'
import { animate, stagger } from 'animejs'

export function useMenuMotion(category: string, query: string, count: number) {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const cards = Array.from(document.querySelectorAll('.product')).slice(0, 12)
    if (!cards.length) return
    const entry = animate(cards, { y: [12,0], opacity: [0.5,1], duration: 300, delay: stagger(24) })
    return () => { entry.revert() }
  }, [category, query, count])
}
