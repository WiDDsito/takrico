import type { Pool } from 'pg'
import type { SessionRepository } from '../application/admin-session.ts'

export function postgresSessions(pool: Pool): SessionRepository {
  return {
    async save(tokenHash, expiresAt) {
      await pool.query(`
        WITH expired AS (DELETE FROM admin_sessions WHERE expires_at <= now())
        INSERT INTO admin_sessions (token_hash, expires_at) VALUES ($1, $2)
      `, [tokenHash, expiresAt])
    },
    async isActive(tokenHash) {
      const result = await pool.query(
        'SELECT 1 FROM admin_sessions WHERE token_hash = $1 AND expires_at > now()',
        [tokenHash],
      )
      return result.rowCount === 1
    },
    async revoke(tokenHash) {
      await pool.query('DELETE FROM admin_sessions WHERE token_hash = $1', [tokenHash])
    },
  }
}
