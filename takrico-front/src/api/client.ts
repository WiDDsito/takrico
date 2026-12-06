const errors: Record<string, string> = {
  PASSWORD_MISMATCH: 'Las contraseñas deben coincidir.',
  INVALID_CODE: 'El código es incorrecto, ha vencido o ya fue utilizado.',
  SETUP_CLOSED: 'La configuración inicial ya se completó.',
  RATE_LIMIT: 'Demasiadas solicitudes. Intenta de nuevo en un minuto.',
  USERNAME_TAKEN: 'Ese usuario ya está registrado.',
  WEAK_PASSWORD: 'Usa al menos 12 caracteres con letras y números, hasta 72 bytes.',
  INVALID_TRANSITION: 'El pedido cambió de etapa. Revisa su estado actual.',
  ORDER_NOT_FOUND: 'No encontramos un pedido con ese código.',
  FORBIDDEN: 'Tu cuenta no tiene permisos para esta acción.',
  INVALID_CREDENTIALS: 'Usuario o contraseña incorrectos.',
  ADMIN_SESSION_REQUIRED: 'Tu sesión ha terminado. Vuelve a ingresar.',
  TOO_MANY_ATTEMPTS: 'Demasiados intentos. Vuelve a intentar en 15 minutos.',
  TOO_MANY_REQUESTS: 'Demasiadas consultas. Intenta de nuevo en un minuto.',
  ORIGIN_FORBIDDEN: 'Este dominio no está autorizado para administrar el local.',
  STORE_CLOSED: 'El local acaba de cerrar.',
  MENU_CHANGED: 'La carta cambió. Revisa el pedido actualizado.',
  INVALID_IMAGE: 'No pudimos abrir la imagen. Elige una foto JPG, PNG o WebP.',
  INVALID_REQUEST: 'Revisa los datos e intenta nuevamente.',
  INVALID_URL: 'Escribe un enlace HTTPS válido.',
  DUPLICATE_PRESENTATION: 'Cada presentación debe tener un nombre distinto.',
}

export class ApiError extends Error {
  code: string
  status: number

  constructor(status: number, code: string) {
    const message = status === 413 ? 'La foto excede el tamaño permitido.' :
      status === 415 ? errors.INVALID_IMAGE :
      errors[code] ?? 'No pudimos completar la operación. Intenta de nuevo.'
    super(message)
    this.code = code
    this.status = status
  }
}

export type Session = { accessToken: string; role: string; permissions: string[] }
let session: Session | undefined
let refreshing: Promise<void> | undefined
export function setSession(value?: Session) { session = value }
export function can(permission: string) { return session?.permissions.includes(permission) ?? false }
function signOut() {
  session = undefined
  if (location.pathname !== '/admin/login') location.replace('/admin/login')
}
async function refresh() {
  if (!refreshing) refreshing = api<Session>('/auth/refresh', { method:'POST' })
    .then(value => { setSession(value) }).finally(() => { refreshing = undefined })
  try { await refreshing } catch (error) {
    if (error instanceof ApiError && [401,403].includes(error.status)) signOut()
    throw error
  }
}
export async function request(path: string, init?: RequestInit) {
  const sessionRegistration = path === '/iam/register' && !new Headers(init?.headers).has('X-Invitation-Token')
  const admin = sessionRegistration || path.startsWith('/admin/') || path === '/auth/register-admin' || path === '/iam/invitations' || (init?.method === 'DELETE' && path.startsWith('/iam/invitations/'))
  if (admin && !session) await refresh()
  const send = () => {
    const headers = new Headers(init?.headers)
    if (admin && session) headers.set('Authorization','Bearer '+session.accessToken)
    return fetch('/api'+path, { credentials:'same-origin', ...init, headers })
  }
  const sentToken = session?.accessToken
  let response = await send()
  if (admin && response.status === 401) {
    if (sentToken === session?.accessToken) await refresh()
    response = await send()
  }
  if (admin && (response.status === 401 || (response.status === 403 && path !== '/auth/register-admin'))) signOut()
  return response
}
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await request(path, init)
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => null)
  if (!response.ok || data === null) throw new ApiError(response.status, data?.code ?? '')
  return data as T
}

export const json = (method: string, data: unknown): RequestInit => ({
  method, body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' },
})
