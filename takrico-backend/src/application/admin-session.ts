export interface SessionRepository {
  save(tokenHash: string, expiresAt: Date): Promise<void>
  isActive(tokenHash: string): Promise<boolean>
  revoke(tokenHash: string): Promise<void>
}

export interface AdminAuthentication {
  login(username: string, password: string): Promise<string | null>
  isActive(token: string): Promise<boolean>
  logout(token: string): Promise<void>
}

export const sessionTtlSeconds = 8 * 60 * 60
