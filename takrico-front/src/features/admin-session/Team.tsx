import { useEffect,useState,type FormEvent } from 'react'
import {api,json} from '../../api/client'
type Invitation={id:string;email:string|null;expires_at:string;used_at:string|null;revoked:boolean}
export function Team(){
  const [rows,setRows]=useState<Invitation[]>([])
  const [url,setUrl]=useState('')
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  const [now,tick]=useState(Date.now)
  async function load(){setRows((await api<{invitations:Invitation[]}>('/iam/invitations')).invitations)}
  function error(e:unknown){setMessage(e instanceof Error?e.message:'No se pudo completar la operación.')}
  useEffect(()=>{void load().catch(error);const timer=setInterval(()=>tick(Date.now()),30000);return ()=>clearInterval(timer)},[])
  async function invite(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const email=String(new FormData(event.currentTarget).get('email')).trim()
    setBusy(true);setMessage('')
    try{const value=await api<{url:string}>('/iam/invitations',json('POST',email?{email}:{}));setUrl(value.url);await load()}
    catch(e){error(e)}finally{setBusy(false)}
  }
  async function revoke(id:string){
    setBusy(true)
    try{await api('/iam/invitations/'+id,{method:'DELETE'});setUrl('');await load()}
    catch(e){error(e)}finally{setBusy(false)}
  }
  return <main className="shell admin"><a href="/admin">← Volver al panel</a><h1>Invitaciones</h1>
    <form className="field-stack" onSubmit={invite}><label>Correo del invitado (opcional)<input type="email" name="email" maxLength={100}/></label>
      <button disabled={busy}>Invitar administrador</button></form>
    {url && <div className="field-stack"><label>Enlace de invitación<input readOnly value={url}/></label><button onClick={()=>navigator.clipboard.writeText(url).then(()=>setMessage('Enlace copiado.')).catch(error)}>Copiar enlace</button></div>}
    <p role="status">{message}</p>
    <div style={{overflowX:'auto'}}><table><thead><tr><th>Invitación</th><th>Estado</th><th>Vigencia</th><th>Acción</th></tr></thead><tbody>{rows.map(row=>{
      const minutes=Math.ceil((Date.parse(row.expires_at)-now)/60000)
      const state=row.used_at?'Aceptada':row.revoked?'Revocada':minutes<=0?'Expirada':'Pendiente'
      return <tr key={row.id}><td>{row.email??row.id.slice(0,8)}</td><td>{state}</td><td>{state==='Pendiente'?minutes+' min':'—'}</td><td>{state==='Pendiente'&&<button disabled={busy} onClick={()=>void revoke(row.id)}>Revocar</button>}</td></tr>
    })}</tbody></table></div></main>
}
