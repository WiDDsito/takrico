import { useEffect,useRef,useState,type FormEvent } from 'react'
import { animate } from 'animejs'
import { api,json } from '../../api/client'
import { AdminLogin } from './Login'

type Mode='login'|'invite'|'forgot'|'reset'
function readToken(value:string) {
  try {
    const url=new URL(value)
    return new URLSearchParams(url.hash.slice(1)).get('token') || url.searchParams.get('token') || ''
  } catch {return value.trim()}
}
export function Access({initial}:{initial:Mode}) {
  const [mode,select]=useState(initial)
  const [token,setToken]=useState(()=>readToken(location.href))
  const [message,report]=useState('')
  const [busy,setBusy]=useState(false)
  const panel=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if(panel.current && !matchMedia('(prefers-reduced-motion: reduce)').matches){
      const motion=animate(panel.current,{opacity:[0.4,1],duration:180})
      return ()=>{motion.revert()}
    }
  },[mode])
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const fields=new FormData(e.currentTarget)
    const username=String(fields.get('username')??'').trim()
    const password=String(fields.get('password')??'')
    setBusy(true);report('')
    try {
      if(mode==='invite'){
        const code=readToken(token)
        if(!/^[a-f0-9]{64}$/.test(code)) throw Error('Introduce el enlace o código de invitación completo.')
        const value=await api<{email:string|null}>('/iam/invitations/validate/'+code)
        const params = new URLSearchParams({ token:code })
        if (value.email) params.set('email',value.email)
        location.assign('/admin/register#'+params)
        return
      }
      if(mode==='forgot'){
        await api('/iam/forgot-password',json('POST',{username}))
        report('Si la cuenta existe, se ha solicitado un enlace de recuperación. En desarrollo local, revisa la consola del servidor.')
        return
      }
      if(password!==fields.get('confirmation')) throw Error('Las contraseñas deben coincidir.')
      await api('/iam/reset-password',json('POST',{token,new_password:password}))
      history.replaceState(null,'','/admin/login');select('login')
      report('Contraseña actualizada. Ya puedes iniciar sesión.')
    }catch(err){report(err instanceof Error?err.message:'No se pudo completar la operación.')}
    finally{setBusy(false)}
  }
  return <main className="shell login"><a className="wordmark" href="/">Ta K Rico<span>.</span></a><h1>Administración</h1>
    <div ref={panel}>{mode==='login'?<><AdminLogin configured onLogin={async()=>location.replace('/admin')}/><a href="/admin/signup">Registrarte</a> <a href="/admin/forgot-password">Recuperar contraseña</a></>:
      <form key={mode} className="field-stack" onSubmit={submit}>
        {mode==='forgot' && <h2>Recuperar acceso</h2>}
        {mode==='invite' ? <label>Enlace o código de invitación<input value={token} onChange={e=>setToken(e.target.value)} required/></label>:<>
          {mode!=='reset' && <label>Correo o usuario<input name="username" maxLength={100} required/></label>}
          {mode!=='forgot' && <><label>Nueva contraseña<input type="password" name="password" autoComplete="new-password" minLength={12} required/></label>
            <small>Al menos 12 caracteres con letras y números, hasta 72 bytes.</small>
            <label>Confirmar contraseña<input type="password" name="confirmation" autoComplete="new-password" required/></label></>}
        </>}
        <button className="primary" disabled={busy}>{busy?'Procesando…':mode==='forgot'?'Solicitar enlace':mode==='reset'?'Guardar contraseña':mode==='invite'?'Validar invitación':'Crear cuenta'}</button>
      </form>}</div><p role="status">{message}</p>
  </main>
}
