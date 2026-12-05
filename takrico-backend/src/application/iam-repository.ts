import type { AdminUser, Invitation, SessionIdentity } from '../domain/iam.ts'

export interface Credentials {
  id: string
  passwordHash: string
}

export interface IamStore {
  findCredentials(username: string): Promise<Credentials | null>
  createAdmin(user: { name: string; username: string; passwordHash: string }): Promise<(AdminUser & Credentials) | null>
  hasAdmin(): Promise<boolean>
  lockSetup(): Promise<void>
  findSession(id: string, userId?: string): Promise<SessionIdentity | null>
  createSession(user: Credentials, tokenHash: string): Promise<string | null>
  rotateSession(previousHash: string, nextHash: string): Promise<string | null>
  revokeSession(tokenHash: string): Promise<void>
  pruneSessions(): Promise<void>
  createInvitation(tokenHash: string, creator: string, email?: string): Promise<Pick<Invitation, 'id' | 'expires_at'>>
  listInvitations(): Promise<Invitation[]>
  revokeInvitation(id: string): Promise<boolean>
  findInvitation(tokenHash: string): Promise<Pick<Invitation, 'email'> | null>
  consumeInvitation(tokenHash: string): Promise<Pick<Invitation, 'email'> | null>
  createPasswordReset(username: string, tokenHash: string): Promise<boolean>
  consumePasswordReset(tokenHash: string): Promise<string | null>
  resetPassword(userId: string, passwordHash: string): Promise<void>
}

export interface IamRepository extends IamStore {
  transaction<T>(work: (store: IamStore) => Promise<T>): Promise<T>
}
