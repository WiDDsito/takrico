import { useRef, useState } from 'react'
import { api } from '../../api/client'

async function preparePhoto(file: File): Promise<Blob> {
  // Encoding in the browser also converts formats that the device can display.
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const ratio = Math.min(1, 1400 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio))
    const context = canvas.getContext('2d')
    if (!context) return file
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob ?? file), 'image/jpeg', 0.86))
  } catch {
    return file
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function PhotoField({ label, value, onChange, onUploading, onError }: {
  label: string; value: string | null; onChange: (url: string | null) => void
  onUploading: (busy: boolean) => void; onError: (error: unknown) => void
}) {
  const library = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  async function upload(file: File | undefined) {
    if (!file) return
    setBusy(true)
    onUploading(true)
    try {
      const body = await preparePhoto(file)
      if (body.size > 8 * 1024 * 1024) throw new Error('La foto excede 8 MB.')
      const result = await api<{ imageUrl: string }>('/admin/media', {
        method: 'POST',
        headers: { 'Content-Type': body.type || 'application/octet-stream' },
        body,
      })
      onChange(result.imageUrl)
    } catch (error) {
      onError(error)
    } finally {
      setBusy(false)
      onUploading(false)
    }
  }

  return <fieldset className="photo-field">
    <legend>{label}</legend>
    {value && <img src={value} alt={label} className="photo-preview" />}
    <div className="button-row">
      <button type="button" disabled={busy} onClick={() => library.current?.click()}>Subir archivo</button>
      <button type="button" disabled={busy} onClick={() => camera.current?.click()}>Tomar foto</button>
      {value && <button type="button" disabled={busy} className="text-button" onClick={() => onChange(null)}>Quitar foto</button>}
    </div>
    <input hidden ref={library} aria-label="Seleccionar archivo de imagen" type="file" accept="image/*" onChange={(event) => {
      void upload(event.target.files?.[0]); event.target.value = ''
    }} />
    <input hidden ref={camera} aria-label="Capturar imagen" type="file" accept="image/*" capture="environment" onChange={(event) => {
      void upload(event.target.files?.[0]); event.target.value = ''
    }} />
    {busy && <p role="status">Subiendo foto…</p>}
  </fieldset>
}
