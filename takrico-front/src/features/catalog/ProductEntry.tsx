import { useState, useRef, useEffect } from 'react'
import type { Item } from '../pickup/types'
import type { Product } from './types'
import { money } from '../../shared/format'
export function ProductEntry({ product, open, selected, select, add, extras }: {
  product: Product; open: boolean; selected: boolean; select: () => void; extras: Product[]; add: (items: Item[], options?: { keepOpen?: boolean }) => boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [addons, setAddons] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [feedback, setFeedback] = useState('')
  useEffect(() => {
    if (selected && !dialog.current?.open) dialog.current?.showModal()
    if (!selected && dialog.current?.open) dialog.current.close()
  }, [selected])
  const [sizeId, setSizeId] = useState(product.presentations[0].id)
  const [sauces, setSauces] = useState<string[]>([])
  const [quantity, setQuantity] = useState(1)
  const size = product.presentations.find(({ id }) => id === sizeId) ?? product.presentations[0]
  const availableSauces = sauces.filter((sauce) => product.sauces.includes(sauce))
  const minimum = Math.min(...product.presentations.map((option) => option.priceCents))

  const selectedAddons = extras.filter(p => addons.includes(p.id))
  const unitPrice = size.priceCents + selectedAddons.reduce((sum, p) => sum + p.presentations[0].priceCents, 0)

  function closeModal() {
    select()
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }))
  }

  function addSelection(keepOpen: boolean) {
    const trimmedNote = note.trim()
    const added = add([{
      productId: product.id, presentationId: size.id, expectedPriceCents: size.priceCents, quantity, sauces: availableSauces,
      ...(trimmedNote && { note: trimmedNote }),
      ...(selectedAddons.length && { addons: selectedAddons.map(extra => ({
        productId: extra.id, presentationId: extra.presentations[0].id, expectedPriceCents: extra.presentations[0].priceCents,
      })) }),
    }], { keepOpen })
    if (!added) {
      setFeedback('No se pudo agregar. El carrito admite hasta 20 opciones distintas.')
      return
    }
    setFeedback(keepOpen ? 'Agregado. Configura la siguiente unidad.' : '')
    setSauces([])
    setAddons([])
    setNote('')
    setQuantity(1)
  }

  return <article className="product" id={product.id}>
    {product.imageUrl && <img className="product-photo" src={product.imageUrl} alt="" loading="lazy" />}
    <div className="product-main">
      <div className="product-heading"><h3>{product.name}</h3>
        <span>{product.presentations.length > 1 ? 'Desde ' : ''}{money(minimum)}</span>
      </div>
      {product.description && <p>{product.description}</p>}
      <button ref={trigger} className="option-button" type="button" onClick={select} aria-expanded={selected}>
        {selected ? 'Ocultar opciones' : open ? 'Elegir' : 'Ver opciones'}
      </button>
      {selected && <dialog className="customize" ref={dialog} onCancel={event => {
        event.preventDefault()
        closeModal()
      }}>
        <header><h2>{product.name}</h2><button type="button" onClick={closeModal}>Cerrar</button></header>
        <form className="product-options" onSubmit={(event) => {
        event.preventDefault()
        addSelection(false)
      }}>
        {(product.presentations.length > 1 || size.label) &&
          <label>Presentación<select value={size.id} onChange={(event) => setSizeId(event.target.value)}>
            {product.presentations.map((option) => <option key={option.id} value={option.id}>
              {option.label ?? 'Única'} · {money(option.priceCents)}
            </option>)}
          </select></label>}
        {product.sauces.length > 0 && <fieldset><legend>Cremas</legend><div className="chips">
          {product.sauces.map((sauce) => <label className="chip" key={sauce}>
            <input type="checkbox" checked={availableSauces.includes(sauce)} onChange={(event) => {
              setSauces(event.target.checked ? [...availableSauces, sauce] : availableSauces.filter((item) => item !== sauce))
            }} />{sauce}
          </label>)}
        </div></fieldset>}
        {extras.length > 0 && <fieldset><legend>Adicionales por unidad</legend><div className="chips">{extras.map(p =>
          <label key={p.id} className="chip"><input type="checkbox" checked={addons.includes(p.id)} disabled={addons.length >= 10 && !addons.includes(p.id)}
            onChange={e => setAddons(e.target.checked ? [...addons,p.id] : addons.filter(id => id !== p.id))}/>{p.name} · {money(p.presentations[0].priceCents)}</label>
        )}</div></fieldset>}
        <label>Nota para esta unidad (opcional)<input maxLength={80} value={note}
          onChange={event => setNote(event.target.value)} placeholder="Ej. papas al hilo, sin ensalada" /></label>
        {open && <><div className="add-row">
          <label>Cantidad<input type="number" min="1" max="20" required value={quantity}
            onChange={(event) => setQuantity(event.target.valueAsNumber || 1)} /></label>
          <button className="primary" type="submit">Agregar · {money(unitPrice * quantity)}</button>
        </div>
        {quantity > 1 && <small>¿Cada una va distinta? Usa «+ Agregar otra distinta» para armarlas una por una.</small>}
        <button type="button" onClick={event => {
          if (event.currentTarget.form?.reportValidity()) addSelection(true)
        }}>+ Agregar otra distinta</button>
        <small role="status">{feedback}</small></>}
      </form></dialog>}
    </div>
  </article>
}
