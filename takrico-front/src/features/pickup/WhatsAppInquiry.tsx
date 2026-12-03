import { useState } from 'react'
import type { Item } from './types'
import type { Product } from '../catalog/types'
import { money, whatsapp } from '../../shared/format'

export function WhatsAppInquiry({ items, products, phone, delivery }: {
  items: Item[]; products: Product[]; phone: string; delivery: boolean
}) {
  const [message, setMessage] = useState('')
  return <form className="field-stack" onChange={() => setMessage('')} onSubmit={event => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const lines = items.map(item => {
      const product = products.find(p => p.id === item.productId)
      const size = product?.presentations.find(s => s.id === item.presentationId)
      return [item.quantity + ' × ' + (product?.name ?? item.productId), size?.label,
        item.sauces.join(', '), money(item.quantity * item.expectedPriceCents)].filter(Boolean).join(' · ')
    })
    setMessage(['Hola, soy ' + data.get('name') + '. Quisiera consultar disponibilidad para ' +
      (delivery ? 'delivery.' : 'recojo.'), ...lines, data.get('address'), data.get('phone'),
      data.get('payment'), data.get('notes'), '¿Me confirman el total y el horario?'].filter(Boolean).join('\n'))
  }}>
    <label>Nombre<input name="name" autoComplete="given-name" required maxLength={80}/></label>
    <label>Teléfono de contacto<input name="phone" type="tel" autoComplete="tel" maxLength={25}/></label>
    {delivery && <label>Dirección y referencia<input name="address" autoComplete="street-address" required maxLength={220}/></label>}
    <label>Pago preferido<select name="payment">{['Efectivo','Yape','Plin','Tarjeta'].map(p => <option key={p}>{p}</option>)}</select></label>
    <label>Indicaciones<textarea name="notes" maxLength={300}/></label>
    <button>Preparar consulta</button>
    {message && <a className="primary" target="_blank" rel="noreferrer" href={whatsapp(phone)+'?text='+encodeURIComponent(message)}>Consultar por WhatsApp</a>}
  </form>
}
