import { mediaIdPattern } from '../application/menu-media.ts'

export const idSchema = { type: 'string', pattern: '^[a-z0-9][a-z0-9-]{0,79}$' }
const phoneSchema = { type: 'string', pattern: '^\\+51[0-9]{9}$' }
const text = (maxLength: number) => ({ type: 'string', maxLength, pattern: '\\S' })
const nullable = (schema: object) => ({ anyOf: [schema, { type: 'null' }] })
const url = { type: 'string', maxLength: 2048, pattern: '^https://' }
const mediaUrl = { type: 'string', pattern: '^/api/media/' + mediaIdPattern + '$' }
const imageUrl = { anyOf: [url, mediaUrl, { type: 'null' }] }
const sauces = { type: 'array', maxItems: 20, uniqueItems: true, items: text(80) }
const price = { type: 'integer', minimum: 1, maximum: 10000000 }

export function object(properties: Record<string, object>) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false }
}

export const loginSchema = object({ username: text(100), password: text(256) })

export const adminNameSchema = text(100)
export const adminUsernameSchema = { type: 'string', maxLength: 100, anyOf: [
  { pattern: '^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$' }, { format: 'email' },
] }
export const adminPasswordSchema = { type: 'string', maxLength: 256 }

const storeFields = object({
  locationUrl: url, whatsappPhone: phoneSchema,
  menuText: { type: 'string', maxLength: 2000 }, menuImageUrl: imageUrl,
})

const time = { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' }
export const storeSchema = {
  ...storeFields,
  properties: { ...storeFields.properties, opensAt: time, closesAt: time, isOpen: { type: 'boolean' } },
}

export const productSchema = object({
  name: text(160), category: text(100), description: nullable(text(1200)),
  imageUrl, isAvailable: { type: 'boolean' }, sauces,
  presentations: {
    type: 'array', minItems: 1, maxItems: 20,
    items: object({ id: idSchema, label: nullable(text(100)), priceCents: price }),
  },
})

export const pickupSchema = object({
  paymentMethod: { type: 'string', enum: ['in_store', 'yape', 'plin'] },
  items: {
    type: 'array', minItems: 1, maxItems: 20,
    items: {
      ...object({
        productId: idSchema, presentationId: idSchema, expectedPriceCents: price,
        quantity: { type: 'integer', minimum: 1, maximum: 20 }, sauces,
        note: { type: 'string', maxLength: 80 },
        addons: {
          type: 'array', maxItems: 10,
          items: object({ productId: idSchema, presentationId: idSchema, expectedPriceCents: price }),
        },
      }),
      required: ['productId', 'presentationId', 'expectedPriceCents', 'quantity', 'sauces'],
    },
  },
})

export function isHttpsUrl(value: string | null): boolean {
  if (value === null) return true
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password
  } catch {
    return false
  }
}


export function isImageUrl(value: string | null): boolean {
  return (value !== null && new RegExp(mediaUrl.pattern).test(value)) || isHttpsUrl(value)
}
