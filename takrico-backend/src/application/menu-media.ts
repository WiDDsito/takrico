export interface MenuMedia {
  save(image: Buffer): Promise<string>
  get(id: string): Promise<Buffer | null>
  normalize(input: Buffer): Promise<Buffer | null>
}

export const mediaIdPattern = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}'
export const mediaPath = (id: string) => '/api/media/' + id
export const imageLimit = 8 * 1024 * 1024
