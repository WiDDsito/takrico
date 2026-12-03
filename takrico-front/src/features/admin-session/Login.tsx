import { useState, type FormEvent } from 'react'
import { login } from './service'
export function AdminLogin({ onLogin, configured }: { onLogin: () => Promise<void>; configured: boolean }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await login(data.get('username'), data.get('password'))
      await onLogin()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No pudimos iniciar sesión.')
    } finally {
      setBusy(false)
    }
  }

  return <>
    {configured ? <form className="field-stack" onSubmit={(event) => void submit(event)}>
      <label>Usuario<input name="username" autoComplete="username" maxLength={100} required /></label>
      <label>Contraseña<input name="password" type="password" autoComplete="current-password" maxLength={256} required /></label>
      <button className="primary" type="submit" disabled={busy}>{busy ? 'Ingresando…' : 'Iniciar sesión'}</button>
      {error && <p role="alert" className="error">{error}</p>}
    </form> : <p role="alert">El acceso de administración aún no está habilitado.</p>}
  </>
}
