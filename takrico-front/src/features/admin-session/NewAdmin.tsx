import { useState, type FormEvent } from 'react'
import { api, json } from '../../api/client'

export function NewAdmin() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const name = String(fields.get('name')).trim()
    const username = String(fields.get('username')).trim()
    const password = String(fields.get('password'))
    setSuccess('')
    setError('')
    if (!name) return setError('Escribe el nombre del administrador.')
    if (!/^[a-z\d][a-z\d._-]{2,99}$/i.test(username) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username)) {
      return setError('Escribe un correo válido o un usuario de al menos tres caracteres.')
    }
    if (Array.from(password).length < 12 || new TextEncoder().encode(password).length > 72 ||
        !/\p{L}/u.test(password) || !/\p{N}/u.test(password)) {
      return setError('Usa al menos 12 caracteres con letras y números, hasta 72 bytes.')
    }
    if (password !== fields.get('confirmation')) return setError('Las contraseñas deben coincidir.')
    setBusy(true)
    try {
      const user = await api<{ username: string }>('/auth/register-admin', json('POST', { name, username, password }))
      form.reset()
      setSuccess('Cuenta administrativa creada para '+user.username+'.')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No pudimos crear la cuenta.')
    } finally { setBusy(false) }
  }
  return <main className="shell login"><a href="/admin">← Volver al panel</a><h1>Crear administrador</h1>
    <form className="field-stack" onSubmit={submit}>
      <label>Nombre<input name="name" required maxLength={100}/></label>
      <label>Correo electrónico o usuario<input name="username" required maxLength={100} autoCapitalize="none" spellCheck={false}/></label>
      <label>Contraseña<input name="password" type="password" required minLength={12} autoComplete="new-password" aria-describedby="password-help"/></label>
      <small id="password-help">Al menos 12 caracteres con letras y números. Máximo 72 bytes.</small>
      <label>Confirmar contraseña<input name="confirmation" type="password" required autoComplete="new-password"/></label>
      <button className="primary" disabled={busy}>{busy ? 'Creando cuenta…' : 'Crear cuenta'}</button>
    </form>
    {error && <p role="alert" className="error">{error}</p>}<p role="status">{success}</p>
  </main>
}
