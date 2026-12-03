import { useEffect, useState, type ReactNode } from 'react'
import { check } from './service'

export function AdminGuard({ children }: { children: ReactNode }) {
  const [ready,setReady] = useState(false)
  const [error,setError] = useState(false)
  useEffect(() => {
    let active = true
    async function verify() {
      try {
        const session = await check()
        if (session.role !== 'ADMIN') { location.replace('/admin/login'); return }
        if (active) { setReady(true); setError(false) }
      } catch { if (active) { setReady(false); setError(true) } }
    }
    void verify()
    const timer = setInterval(verify,60000)
    return () => { active=false; clearInterval(timer) }
  },[])
  if (error) return <main className="shell"><p role="alert">No pudimos comprobar el acceso al panel.</p><button onClick={() => location.reload()}>Reintentar</button></main>
  return ready ? children : <main className="shell" role="status">Comprobando sesión…</main>
}
