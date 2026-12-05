export type Role = 'ADMIN'

export interface AdminUser {
  id: string
  name: string
  username: string
  role: Role
}

export interface SessionIdentity {
  id: string
  role: Role
  permissions: string[]
}

export interface Identity extends SessionIdentity {
  exp: number
}

export interface Invitation {
  id: string
  email: string | null
  expires_at: Date
  used_at: Date | null
  revoked: boolean
}

export type AccessFailure =
  | 'SETUP_CLOSED' | 'WRONG_SETUP_CODE' | 'INVITATION_FORBIDDEN' | 'INVITATION_INVALID'
  | 'INVITATION_INACTIVE' | 'RESET_INVALID' | 'WEAK_PASSWORD' | 'USERNAME_TAKEN' | 'PASSWORD_MISMATCH'

export class AccessError extends Error {
  readonly reason: AccessFailure

  constructor(reason: AccessFailure) {
    super(reason)
    this.reason = reason
  }
}
