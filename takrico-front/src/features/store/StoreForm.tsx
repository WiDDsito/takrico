import { useState, type FormEvent } from 'react'
import { PhotoField } from '../media/PhotoField'
import type { Store } from './types'
export function StoreForm({ value, onSave, onError }: {
  value: Store; onSave: (store: Store) => Promise<void>; onError: (error: unknown) => void
}) {
  const [form, setForm] = useState(value)
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const phone = form.whatsappPhone.replace(/\s/g, '')
    if (!/^\+51[0-9]{9}$/.test(phone)) {
      onError(new Error('Escribe un número de WhatsApp en formato +51 seguido de 9 dígitos.'))
      return
    }
    setBusy(true)
    try {
      await onSave({ ...form, whatsappPhone: phone, locationUrl: form.locationUrl.trim() })
    } catch (error) {
      onError(error)
    } finally {
      setBusy(false)
    }
  }

  return <form className="field-stack admin-form" onSubmit={(event) => void submit(event)}>
    <h2>Datos del local</h2>
    <fieldset><legend>Horario diario · hora de Perú</legend>
      <label>Apertura<input type="time" required value={form.opensAt ?? '20:00'} onChange={e => setForm({ ...form, opensAt: e.target.value })}/></label>
      <label>Cierre<input type="time" required value={form.closesAt ?? '03:00'} onChange={e => setForm({ ...form, closesAt: e.target.value })}/></label>
    </fieldset>
    <label>Enlace de ubicación<input type="url" required value={form.locationUrl} maxLength={2048}
      onChange={(event) => setForm({ ...form, locationUrl: event.target.value })} /></label>
    <label>WhatsApp<input type="tel" required value={form.whatsappPhone} maxLength={20}
      onChange={(event) => setForm({ ...form, whatsappPhone: event.target.value })} /></label>
    <label>Texto de la carta<textarea value={form.menuText} maxLength={2000}
      onChange={(event) => setForm({ ...form, menuText: event.target.value })} /></label>
    <PhotoField label="Foto de portada" value={form.menuImageUrl} onUploading={setUploading}
      onChange={(menuImageUrl) => setForm((current) => ({ ...current, menuImageUrl }))} onError={onError} />
    <button className="primary" type="submit" disabled={uploading || busy}>{busy ? 'Guardando…' : 'Guardar local'}</button>
  </form>
}
