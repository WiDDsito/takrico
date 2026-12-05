import { useState, type FormEvent } from 'react'
import { api, json, setSession, type Session } from '../../api/client'

export function Register() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const invitation = new URLSearchParams(location.hash.slice(1))
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const username = String(fields.get('username')).trim()
    const password = String(fields.get('password'))
    const confirmPassword = String(fields.get('confirmPassword'))
    if (password !== confirmPassword) return setError('Las contraseñas deben coincidir.')
    setError('')
    setBusy(true)
    try {
      const init = json('POST', { username, password, confirmPassword })
      const token = invitation.get('token')
      if (token) init.headers = { ...init.headers, 'X-Invitation-Token': token }
      const session = await api<Session>('/iam/register', init)
      setSession(session)
      location.replace('/admin')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No pudimos crear la cuenta.')
      setBusy(false)
    }
  }
  return <main className="register-page"><div className="shell login">
    <a className="wordmark" href="/">Ta K Rico<span>.</span></a><h1>Administración</h1>
    <h2>Crear cuenta</h2>{!invitation.has('token') && <p>Para registrar otra cuenta necesitas una sesión administrativa o <a href="/admin/invite">una invitación</a>.</p>}<form className="field-stack" onSubmit={submit}>
      <label>Usuario<input name="username" autoComplete="username" autoCapitalize="none" defaultValue={invitation.get('email') ?? ''} required maxLength={100}/></label>
      <label>Contraseña<input name="password" type="password" autoComplete="new-password" required minLength={12}/></label>
      <small>Al menos 12 caracteres con letras y números, hasta 72 bytes.</small>
      <label>Repetir contraseña<input name="confirmPassword" type="password" autoComplete="new-password" required/></label>
      <button className="primary" disabled={busy}>{busy ? 'Creando cuenta…' : 'Registrarse'}</button>
      {error && <p role="alert">{error}</p>}
    </form><a href="/admin/login">¿Ya tienes cuenta? Inicia sesión</a>
  </div></main>
}
