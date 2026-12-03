import { api, json, setSession } from '../../api/client'
export async function login(username: FormDataEntryValue | null, password: FormDataEntryValue | null) {
  const session = await api<{accessToken:string; role:string; permissions:string[]}>('/iam/login', json('POST',{username,password}))
  if (session.role !== 'ADMIN') {
    await logout()
    throw new Error('Tu cuenta no tiene acceso a administración.')
  }
  setSession(session)
}
export const check = () => api<{role:string}>('/admin/session')
export async function logout() {
  await api('/auth/logout',{ method:'POST' })
  setSession()
}
