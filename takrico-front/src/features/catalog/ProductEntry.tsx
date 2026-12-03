import { useState, useRef, useEffect } from 'react'
import type { Item } from '../pickup/types'
import type { Product } from './types'
import { money } from '../../shared/format'
export function ProductEntry({ product, open, selected, select, add, extras }: {
  product: Product; open: boolean; selected: boolean; select: () => void; extras: Product[]; add: (items: Item[]) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [addons, setAddons] = useState<string[]>([])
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

  return <article className="product" id={product.id}>
    {product.imageUrl && <img className="product-photo" src={product.imageUrl} alt="" loading="lazy" />}
    <div className="product-main">
      <div className="product-heading"><h3>{product.name}</h3>
        <span>{product.presentations.length > 1 ? 'Desde ' : ''}{money(minimum)}</span>
      </div>
      {product.description && <p>{product.description}</p>}
      <button className="option-button" type="button" onClick={select} aria-expanded={selected}>
        {selected ? 'Ocultar opciones' : open ? 'Elegir' : 'Ver opciones'}
      </button>
      {selected && <dialog className="customize" ref={dialog} onCancel={select}><header><h2>{product.name}</h2><button type="button" onClick={select}>Cerrar</button></header><form className="product-options" onSubmit={(event) => {
        event.preventDefault()
        const lines = extras.filter(p => addons.includes(p.id)).map(p => ({
          productId: p.id, presentationId: p.presentations[0].id,
          expectedPriceCents: p.presentations[0].priceCents, quantity, sauces: [],
        }))
        add([{ productId: product.id, presentationId: size.id, expectedPriceCents: size.priceCents, quantity, sauces: availableSauces }, ...lines])
        setAddons([])
        setQuantity(1)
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
          <label key={p.id} className="chip"><input type="checkbox" checked={addons.includes(p.id)}
            onChange={e => setAddons(e.target.checked ? [...addons,p.id] : addons.filter(id => id !== p.id))}/>{p.name} · {money(p.presentations[0].priceCents)}</label>
        )}</div></fieldset>}
        {open && <div className="add-row">
          <label>Cantidad<input type="number" min="1" max="20" required value={quantity}
            onChange={(event) => setQuantity(event.target.valueAsNumber || 1)} /></label>
          <button className="primary" type="submit">Agregar · {money((size.priceCents + extras.filter(p => addons.includes(p.id)).reduce((sum,p) => sum+p.presentations[0].priceCents,0)) * quantity)}</button>
        </div>}
      </form></dialog>}
    </div>
  </article>
}
