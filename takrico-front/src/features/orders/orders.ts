import { useEffect, useState } from 'react'
import { api, request, ApiError } from '../../api/client'

export const labels = {
  RECIBIDO:'Recibido', EN_PREPARACION:'En preparación', LISTO_PARA_RECOGER:'Listo para recoger',
  EN_CAMINO:'En camino', ENTREGADO:'Entregado',
}
export type Status = keyof typeof labels
export type Order = { order_id:string; short_code?:string|null; status:Status; mode:'pickup'|'delivery'; created_at:string; updated_at:string }
export function stages(mode: Order['mode']): Status[] {
  return ['RECIBIDO','EN_PREPARACION',mode === 'pickup' ? 'LISTO_PARA_RECOGER' : 'EN_CAMINO','ENTREGADO']
}
export const trackingKey = 'takrico.tracking'
const legacyCodePattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.[A-Za-z0-9_-]{16}$/
const shortCodePattern = /^(?:TKR-)?[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/i

type TrackingCode = { kind: 'legacy'; id: string; token: string } | { kind: 'short'; code: string }
export function parseTrackingCode(raw: string): TrackingCode | null {
  const value = raw.trim()
  if (legacyCodePattern.test(value)) {
    const [id, token] = value.split('.')
    return { kind: 'legacy', id: id!, token: token! }
  }
  if (shortCodePattern.test(value)) return { kind: 'short', code: value.toUpperCase().replace(/^TKR-/, '') }
  return null
}

export function savedCode() {
  try { return localStorage.getItem(trackingKey) ?? '' } catch { return '' }
}
export function remember(code:string) {
  try { localStorage.setItem(trackingKey,code) } catch { /* The receipt also carries the code. */ }
}

export function forget(code: string) {
  try {
    if (savedCode() === code) localStorage.removeItem(trackingKey)
  } catch { /* The browser may block storage. */ }
}

// Each SSE frame invalidates the corresponding snapshot, including on reconnect.
export function useLiveOrders<T>(path:string, events:string, token?:string) {
  const [data,setData] = useState<T>()
  const [message,setMessage] = useState('')
  useEffect(() => {
    setData(undefined)
    setMessage('')
    if (!path) return
    const controller = new AbortController()
    const init = { signal:controller.signal, headers:token ? {'X-Tracking-Token':token} : undefined }
    let retry: ReturnType<typeof setTimeout>
    async function connect() {
      let reader: ReadableStreamDefaultReader<string> | undefined
      let delay = 2000
      try {
        const response = await request(events,init)
        if (!response.ok) throw new ApiError(response.status,(await response.json()).code)
        reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
        let pending = ''
        while (!controller.signal.aborted) {
          const { value,done } = await reader.read()
          if (done) break
          pending += value
          const frames = pending.split('\n\n')
          pending = frames.pop() ?? ''
          if (frames.some(frame => frame.startsWith('data:'))) {
            const snapshot = await api<T>(path,init)
            if (!controller.signal.aborted) { setData(snapshot); setMessage('') }
          }
        }
      } catch (error) {
        if (controller.signal.aborted) return
        if (error instanceof ApiError && [400,401,403,404].includes(error.status)) {
          setData(undefined); setMessage(error.message); return
        }
        if (error instanceof ApiError && error.status === 429) {
          delay = 60_000
          setMessage(error.message)
        }
      } finally {
        await reader?.cancel().catch(() => {})
      }
      if (!controller.signal.aborted) {
        if (delay === 2000) setMessage('Reconectando con el local…')
        retry = setTimeout(connect,delay)
      }
    }
    void connect()
    return () => { controller.abort(); clearTimeout(retry) }
  },[path,events,token])
  return { data,message }
}
