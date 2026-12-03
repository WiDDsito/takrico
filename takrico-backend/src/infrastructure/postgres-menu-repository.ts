import type { Pool } from 'pg'
import type { MenuRepository } from '../application/get-menu.ts'
import type { StoreRepository } from '../application/manage-store.ts'
import type { PickupContext } from '../application/prepare-pickup.ts'
import type { AdminProduct, MenuSnapshot, StoreProfile } from '../domain/menu.ts'

const localTime = "(CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::time"
const scheduleColumns = `
  to_char(opens_at, 'HH24:MI') AS "opensAt", to_char(closes_at, 'HH24:MI') AS "closesAt",
  CASE WHEN opens_at > closes_at THEN ${localTime} >= opens_at OR ${localTime} < closes_at
       ELSE ${localTime} >= opens_at AND ${localTime} < closes_at END AS "isOpen"`

export class PostgresMenuRepository implements MenuRepository, StoreRepository {
  private readonly pool: Pool

  constructor(pool: Pool) {
    this.pool = pool
  }

  async getMenu(): Promise<MenuSnapshot> {
    return (await this.readContext()).menu
  }

  async getPickupContext(): Promise<PickupContext> {
    return this.readContext()
  }

  private async readContext(): Promise<PickupContext> {
    const { rows } = await this.pool.query<StoreProfile & { products: MenuSnapshot['products'] }>(`
      SELECT ${scheduleColumns}, settings.location_url AS "locationUrl",
        settings.whatsapp_phone AS "whatsappPhone", settings.menu_text AS "menuText",
        settings.menu_image_url AS "menuImageUrl",
        COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id', product.id,
            'category', product.category,
            'name', product.name,
            'description', product.description,
            'imageUrl', product.image_url,
            'presentations', (
              SELECT jsonb_agg(jsonb_build_object(
                'id', presentation.id,
                'label', presentation.label,
                'priceCents', presentation.price_cents
              ) ORDER BY presentation.sort_order, presentation.id)
              FROM menu_presentations AS presentation
              WHERE presentation.product_id = product.id
            ),
            'sauces', COALESCE((
              SELECT jsonb_agg(sauce.name ORDER BY sauce.name)
              FROM menu_sauces AS sauce
              JOIN menu_product_sauces AS choice ON choice.sauce_id = sauce.id
              WHERE choice.product_id = product.id
            ), '[]'::jsonb)
          ) ORDER BY product.category, product.sort_order, product.id)
          FROM menu_products AS product
          WHERE product.is_available
            AND EXISTS (
              SELECT 1 FROM menu_presentations WHERE product_id = product.id
            )
        ), '[]'::jsonb) AS products
      FROM store_settings AS settings
      WHERE settings.id = 1
    `)

    const snapshot = rows[0]
    if (!snapshot) throw new Error('Store settings are missing. Apply the initial migration.')
    const { products, ...store } = snapshot
    return { store, menu: { isOpen: store.isOpen, products } }
  }

  async getStore(): Promise<StoreProfile> {
    const { rows } = await this.pool.query<StoreProfile>(`
      SELECT ${scheduleColumns}, location_url AS "locationUrl",
        whatsapp_phone AS "whatsappPhone", menu_text AS "menuText",
        menu_image_url AS "menuImageUrl"
      FROM store_settings WHERE id = 1
    `)
    const store = rows[0]
    if (!store) throw new Error('Store settings are missing')
    return store
  }

  async updateStore(store: StoreProfile): Promise<void> {
    const result = await this.pool.query(`
      UPDATE store_settings SET is_open = $1, location_url = $2, whatsapp_phone = $3,
        menu_text = $4, menu_image_url = $5, opens_at = COALESCE($6::time, opens_at),
        closes_at = COALESCE($7::time, closes_at) WHERE id = 1
    `, [store.isOpen, store.locationUrl, store.whatsappPhone, store.menuText, store.menuImageUrl, store.opensAt, store.closesAt])
    if (result.rowCount !== 1) throw new Error('Store settings are missing')
  }

  async listProducts(): Promise<AdminProduct[]> {
    const { rows } = await this.pool.query<AdminProduct>(`
      SELECT product.id, product.category, product.name, product.description,
        product.image_url AS "imageUrl", product.is_available AS "isAvailable",
        COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id', presentation.id, 'label', presentation.label, 'priceCents', presentation.price_cents
          ) ORDER BY presentation.sort_order, presentation.id)
          FROM menu_presentations AS presentation WHERE presentation.product_id = product.id
        ), '[]'::jsonb) AS presentations,
        COALESCE((
          SELECT jsonb_agg(sauce.name ORDER BY sauce.name) FROM menu_sauces AS sauce
          JOIN menu_product_sauces AS choice ON choice.sauce_id = sauce.id
          WHERE choice.product_id = product.id
        ), '[]'::jsonb) AS sauces
      FROM menu_products AS product
      ORDER BY product.category, product.sort_order, product.id
    `)
    return rows
  }

  async saveProduct(product: AdminProduct): Promise<void> {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      await client.query(`
        INSERT INTO menu_products (id, category, name, description, image_url, is_available)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (id) DO UPDATE SET category = EXCLUDED.category, name = EXCLUDED.name,
          description = EXCLUDED.description, image_url = EXCLUDED.image_url,
          is_available = EXCLUDED.is_available
      `, [product.id, product.category, product.name, product.description, product.imageUrl, product.isAvailable])

      await client.query('DELETE FROM menu_presentations WHERE product_id = $1', [product.id])
      await client.query(`
        INSERT INTO menu_presentations (product_id, id, label, price_cents, sort_order)
        SELECT $1, option->>'id', option->>'label', (option->>'priceCents')::integer, ordinality - 1
        FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS options(option, ordinality)
      `, [product.id, JSON.stringify(product.presentations)])

      await client.query(`
        INSERT INTO menu_sauces (id, name)
        SELECT gen_random_uuid()::text, name FROM unnest($1::text[]) AS input(name)
        ORDER BY name ON CONFLICT (name) DO NOTHING
      `, [product.sauces])
      await client.query('DELETE FROM menu_product_sauces WHERE product_id = $1', [product.id])
      await client.query(`
        INSERT INTO menu_product_sauces (product_id, sauce_id)
        SELECT $1, id FROM menu_sauces WHERE name = ANY($2::text[])
      `, [product.id, product.sauces])
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }
}
