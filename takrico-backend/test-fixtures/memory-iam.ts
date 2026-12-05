import { randomUUID } from 'node:crypto'
import type { Credentials, IamRepository, IamStore } from '../src/application/iam-repository.ts'
import type { AdminUser, Invitation } from '../src/domain/iam.ts'

export class MemoryIam implements IamRepository {
  users = new Map<string, AdminUser & Credentials>()
  sessions = new Map<string, { userId: string; tokenHash: string }>()
  invitations = new Map<string, Invitation & { tokenHash: string }>()
  resets = new Map<string, { userId: string; used: boolean }>()

  async transaction<T>(work: (store: IamStore) => Promise<T>) {
    const snapshot = structuredClone({
      users: this.users, sessions: this.sessions, invitations: this.invitations, resets: this.resets,
    })
    try {
      return await work(this)
    } catch (error) {
      Object.assign(this, snapshot)
      throw error
    }
  }

  async hasAdmin() { return this.users.size > 0 }
  async lockSetup() {}
  async findCredentials(username: string) { return this.users.get(username) ?? this.users.get(username.trim()) ?? null }
  async createAdmin(input: { username: string; name: string; passwordHash: string }) {
    if (this.users.has(input.username)) return null
    const user = { ...input, id: randomUUID(), role: 'ADMIN' as const }
    this.users.set(input.username, user)
    return user
  }

  async findSession(id: string, userId?: string) {
    const session = this.sessions.get(id)
    const user = [...this.users.values()].find(user => user.id === session?.userId)
    if (!user || (userId && user.id !== userId)) return null
    return { id: user.id, role: user.role, permissions: ['orders:read_all', 'orders:update_status'] }
  }
  async createSession(user: Credentials, tokenHash: string) {
    const match = [...this.users.values()].some(({ id, passwordHash }) => id === user.id && passwordHash === user.passwordHash)
    if (!match) return null
    const id = randomUUID()
    this.sessions.set(id, { userId: user.id, tokenHash })
    return id
  }
  async rotateSession(previousHash: string, nextHash: string) {
    for (const [id, session] of this.sessions) {
      if (session.tokenHash !== previousHash) continue
      session.tokenHash = nextHash
      return id
    }
    return null
  }
  async revokeSession(tokenHash: string) {
    for (const [id, session] of this.sessions) if (session.tokenHash === tokenHash) this.sessions.delete(id)
  }
  async pruneSessions() {}

  async createInvitation(tokenHash: string, _creator: string, email?: string) {
    const id = randomUUID()
    const expires_at = new Date(Date.now() + 86_400_000)
    this.invitations.set(id, { id, tokenHash, email: email ?? null, expires_at, used_at: null, revoked: false })
    return { id, expires_at }
  }
  async listInvitations() {
    return [...this.invitations.values()].map(({ tokenHash: _tokenHash, ...invitation }) => invitation)
  }
  async revokeInvitation(id: string) {
    const invitation = this.invitations.get(id)
    if (!invitation || invitation.revoked || invitation.used_at) return false
    invitation.revoked = true
    return true
  }
  private activeInvitation(tokenHash: string) {
    return [...this.invitations.values()].find(invitation =>
      invitation.tokenHash === tokenHash && !invitation.revoked && !invitation.used_at)
  }
  async findInvitation(tokenHash: string) {
    const invitation = this.activeInvitation(tokenHash)
    return invitation ? { email: invitation.email } : null
  }
  async consumeInvitation(tokenHash: string) {
    const invitation = this.activeInvitation(tokenHash)
    if (!invitation) return null
    invitation.used_at = new Date()
    return { email: invitation.email }
  }

  async createPasswordReset(username: string, tokenHash: string) {
    const user = this.users.get(username)
    if (!user) return false
    this.resets.set(tokenHash, { userId: user.id, used: false })
    return true
  }
  async consumePasswordReset(tokenHash: string) {
    const reset = this.resets.get(tokenHash)
    if (!reset || reset.used) return null
    reset.used = true
    return reset.userId
  }
  async resetPassword(userId: string, passwordHash: string) {
    const user = [...this.users.values()].find(user => user.id === userId)!
    user.passwordHash = passwordHash
    for (const reset of this.resets.values()) if (reset.userId === userId) reset.used = true
    for (const [id, session] of this.sessions) if (session.userId === userId) this.sessions.delete(id)
  }
}
