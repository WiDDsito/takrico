import type { Pool, PoolClient } from 'pg'
import type { AdminUser, Invitation, SessionIdentity } from '../domain/iam.ts'
import type { Credentials, IamRepository, IamStore } from '../application/iam-repository.ts'

const liveToken = 'used_at IS NULL AND expires_at > now()'
const activeInvitation = liveToken + ' AND NOT revoked'

function useDatabase(db: Pool | PoolClient): IamStore {
  return {
    async findCredentials(username) {
      const { rows } = await db.query<Credentials>(`
        SELECT id, password_hash AS "passwordHash" FROM users
        WHERE username = $1 OR username = $2 ORDER BY (username = $1) DESC LIMIT 1`, [username, username.trim()])
      return rows[0] ?? null
    },
    async createAdmin({ name, username, passwordHash }) {
      const { rows } = await db.query<AdminUser & Credentials>(`
        INSERT INTO users (name, username, password_hash, role) VALUES ($1, $2, $3, 'ADMIN')
        ON CONFLICT (username) DO NOTHING RETURNING id, name, username, role, password_hash AS "passwordHash"
      `, [name, username, passwordHash])
      return rows[0] ?? null
    },
    async hasAdmin() {
      return Boolean((await db.query("SELECT 1 FROM users WHERE role = 'ADMIN' LIMIT 1")).rowCount)
    },
    async lockSetup() {
      await db.query('SELECT pg_advisory_xact_lock(68124071)')
    },
    async findSession(id, userId) {
      const { rows } = await db.query<SessionIdentity>(`
        SELECT u.id, u.role, r.permissions FROM refresh_sessions s
        JOIN users u ON u.id = s.user_id JOIN roles r ON r.name = u.role
        WHERE s.id = $1 AND s.expires_at > now() AND ($2::uuid IS NULL OR u.id = $2)
      `, [id, userId])
      return rows[0] ?? null
    },
    async createSession(user, tokenHash) {
      const { rows } = await db.query<{ id: string }>(`
        INSERT INTO refresh_sessions (user_id, token_hash, expires_at)
        SELECT id, $2, now() + interval '8 hours' FROM users WHERE id = $1 AND password_hash = $3
        FOR SHARE RETURNING id
      `, [user.id, tokenHash, user.passwordHash])
      return rows[0]?.id ?? null
    },
    async rotateSession(previousHash, nextHash) {
      const { rows } = await db.query<{ id: string }>(`
        UPDATE refresh_sessions SET token_hash = $2 WHERE token_hash = $1 AND expires_at > now() RETURNING id
      `, [previousHash, nextHash])
      return rows[0]?.id ?? null
    },
    async revokeSession(tokenHash) {
      await db.query('DELETE FROM refresh_sessions WHERE token_hash = $1', [tokenHash])
    },
    async pruneSessions() {
      await db.query('DELETE FROM refresh_sessions WHERE expires_at <= now()')
    },
    async createInvitation(tokenHash, creator, email) {
      const { rows } = await db.query<Pick<Invitation, 'id' | 'expires_at'>>(`
        INSERT INTO admin_invitations (token_hash, email, created_by, expires_at)
        VALUES ($1, $2, $3, now() + interval '24 hours') RETURNING id, expires_at
      `, [tokenHash, email, creator])
      if (!rows[0]) throw new Error('Invitation could not be saved')
      return rows[0]
    },
    async listInvitations() {
      const { rows } = await db.query<Invitation>(`
        SELECT id, email, expires_at, used_at, revoked FROM admin_invitations ORDER BY expires_at DESC
      `)
      return rows
    },
    async revokeInvitation(id) {
      const { rowCount } = await db.query(
        'UPDATE admin_invitations SET revoked = true WHERE id = $1 AND ' + activeInvitation, [id],
      )
      return Boolean(rowCount)
    },
    async findInvitation(tokenHash) {
      const { rows } = await db.query<Pick<Invitation, 'email'>>(
        'SELECT email FROM admin_invitations WHERE token_hash = $1 AND ' + activeInvitation, [tokenHash],
      )
      return rows[0] ?? null
    },
    async consumeInvitation(tokenHash) {
      const { rows } = await db.query<Pick<Invitation, 'email'>>(
        'UPDATE admin_invitations SET used_at = now() WHERE token_hash = $1 AND ' + activeInvitation + ' RETURNING email',
        [tokenHash],
      )
      return rows[0] ?? null
    },
    async createPasswordReset(username, tokenHash) {
      const { rowCount } = await db.query(`
        INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
        SELECT id, $2, now() + interval '30 minutes' FROM users WHERE username = $1 AND role = 'ADMIN'
        FOR SHARE RETURNING user_id
      `, [username, tokenHash])
      return Boolean(rowCount)
    },
    async consumePasswordReset(tokenHash) {
      const { rows } = await db.query<{ id: string }>(`
        SELECT u.id FROM users u JOIN password_reset_tokens t ON t.user_id = u.id
        WHERE token_hash = $1 AND ` + liveToken + ' FOR UPDATE OF u', [tokenHash])
      const user = rows[0]
      if (!user) return null
      const { rowCount } = await db.query(
        'UPDATE password_reset_tokens SET used_at = now() WHERE token_hash = $1 AND ' + liveToken, [tokenHash],
      )
      return rowCount ? user.id : null
    },
    async resetPassword(userId, passwordHash) {
      await db.query('UPDATE users SET password_hash = $2 WHERE id = $1', [userId, passwordHash])
      await db.query('UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [userId])
      await db.query('DELETE FROM refresh_sessions WHERE user_id = $1', [userId])
    },
  }
}

export function postgresIamRepository(pool: Pool): IamRepository {
  return {
    ...useDatabase(pool),
    async transaction(work) {
      const client = await pool.connect()
      let releaseError: Error | boolean | undefined
      try {
        await client.query('BEGIN')
        const result = await work(useDatabase(client))
        await client.query('COMMIT')
        return result
      } catch (error) {
        try {
          await client.query('ROLLBACK')
        } catch (rollbackError) {
          releaseError = rollbackError instanceof Error ? rollbackError : true
          throw new AggregateError([error, rollbackError], 'IAM transaction rollback failed')
        }
        throw error
      } finally {
        client.release(releaseError)
      }
    },
  }
}
