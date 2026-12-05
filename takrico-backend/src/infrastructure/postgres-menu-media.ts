import { createHash } from 'node:crypto'
import sharp from 'sharp'
import type { Pool } from 'pg'
import type { MenuMedia } from '../application/menu-media.ts'

export function postgresMenuMedia(pool: Pool): MenuMedia {
  return {
    async normalize(input) {
      if (!Buffer.isBuffer(input) || input.length === 0) return null
      try {
        const pipeline = sharp(input, { limitInputPixels: 25_000_000, failOn: 'warning' })
        const { format } = await pipeline.metadata()
        if (!format || !['jpeg', 'png', 'webp', 'heif', 'avif'].includes(format)) return null
        return await pipeline.autoOrient()
          .resize(1400, 1400, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 83 })
          .toBuffer()
      } catch {
        return null
      }
    },
    async save(image) {
      const checksum = createHash('sha256').update(image).digest('hex')
      const { rows } = await pool.query<{ id: string }>(`
        INSERT INTO menu_media (checksum, image_bytes) VALUES ($1, $2)
        ON CONFLICT (checksum) DO NOTHING RETURNING id
      `, [checksum, image])
      const saved = rows[0] ?? (await pool.query<{ id: string }>(
        'SELECT id FROM menu_media WHERE checksum = $1', [checksum],
      )).rows[0]
      if (!saved) throw new Error('Image could not be saved')
      return saved.id
    },
    async get(id) {
      const { rows } = await pool.query<{ image: Buffer }>(
        'SELECT image_bytes AS image FROM menu_media WHERE id = $1', [id],
      )
      return rows[0]?.image ?? null
    },
  }
}
