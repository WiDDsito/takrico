import { useState, type FormEvent } from 'react'
import { PhotoField } from '../media/PhotoField'
import type { AdminProduct } from './types'
import { slug, money } from '../../shared/format'
type PresentationDraft = { id: string; label: string; price: string }

export function ProductForm({ value, categories, onSave, onError }: {
  value: AdminProduct; categories: string[]; onSave: (product: AdminProduct) => Promise<void>
  onError: (error: unknown) => void
}) {
  const [form, setForm] = useState(value)
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sauces, setSauces] = useState(value.sauces.join(', '))
  const [presentations, setPresentations] = useState<PresentationDraft[]>(value.presentations.map((option) => ({
    id: option.id, label: option.label ?? '', price: option.priceCents ? (option.priceCents / 100).toFixed(2) : '',
  })))

  function changePresentation(index: number, change: Partial<PresentationDraft>) {
    setPresentations(presentations.map((option, position) => position === index ? { ...option, ...change } : option))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = form.name.trim()
    const category = form.category.trim()
    const options = presentations.map(({ id, label, price }) => ({
      id: id || slug(label) || 'unica',
      label: label.trim() || null,
      priceCents: Math.round(Number(price.trim().replace(',', '.')) * 100),
    }))
    if (!name || !category || options.some((option) => !Number.isFinite(option.priceCents) || option.priceCents < 1 || option.priceCents > 10_000_000)) {
      onError(new Error('Completa el nombre, la categoría y un precio válido para cada presentación.'))
      return
    }
    if (options.length > 1 && options.some((option) => !option.label)) {
      onError(new Error('Escribe un nombre para cada presentación.'))
      return
    }

    setBusy(true)
    try {
      const id = value.id || (slug(name).slice(0, 63) || 'producto') + '-' +
        crypto.randomUUID().slice(0, 8)
      await onSave({
        ...form, id, name, category, description: form.description?.trim() || null, presentations: options,
        sauces: [...new Set(sauces.split(',').map((sauce) => sauce.trim()).filter(Boolean))],
      })
    } catch (error) {
      onError(error)
    } finally {
      setBusy(false)
    }
  }

  return <form className="field-stack admin-form" onSubmit={(event) => void submit(event)}>
    <h2>{value.id ? 'Editar producto' : 'Nuevo producto'}</h2>
    <label>Nombre<input required value={form.name} maxLength={160} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
    <label>Categoría<input required value={form.category} maxLength={100} list="categories" onChange={(event) => setForm({ ...form, category: event.target.value })} /></label>
    <datalist id="categories">{categories.map((category) => <option value={category} key={category} />)}</datalist>
    <label>Descripción<textarea value={form.description ?? ''} maxLength={1200}
      onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
    <PhotoField label="Foto del producto" value={form.imageUrl} onUploading={setUploading}
      onChange={(imageUrl) => setForm((current) => ({ ...current, imageUrl }))} onError={onError} />
    <fieldset><legend>Presentaciones y precios</legend>
      {presentations.map((option, index) => <div className="presentation" key={index}>
        <label>Presentación<input value={option.label} maxLength={100} placeholder="Por ejemplo, Familiar"
          onChange={(event) => changePresentation(index, { label: event.target.value })} /></label>
        <label>Precio en S/<input required value={option.price} inputMode="decimal" placeholder="0.00"
          onChange={(event) => changePresentation(index, { price: event.target.value })} /></label>
        {presentations.length > 1 && <button type="button" aria-label={'Quitar presentación ' + (index + 1)}
          onClick={() => setPresentations(presentations.filter((_, position) => position !== index))}>Quitar</button>}
      </div>)}
      <button type="button" disabled={presentations.length >= 20} onClick={() => setPresentations([...presentations, { id: '', label: '', price: '' }])}>
        Añadir presentación
      </button>
    </fieldset>
    <label>Cremas separadas por comas<input value={sauces} maxLength={1600} onChange={(event) => setSauces(event.target.value)} /></label>
    <label className="check"><input type="checkbox" checked={form.isAvailable}
      onChange={(event) => setForm({ ...form, isAvailable: event.target.checked })} /> Visible en la carta</label>
    <button className="primary" type="submit" disabled={uploading || busy}>{busy ? 'Guardando…' : 'Guardar producto'}</button>
  </form>
}
