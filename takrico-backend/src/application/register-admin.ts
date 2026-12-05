import { timingSafeEqual } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { AccessError } from '../domain/iam.ts'
import { digest } from './digest.ts'
import type { IamRepository, IamStore } from './iam-repository.ts'
import { consumeInvitation } from './manage-invitations.ts'

export interface AdminRegistration {
  username: string
  password: string
  name?: string
}

export async function hashAdminPassword(password: string) {
  if (Array.from(password).length < 12 || bcrypt.truncates(password) ||
      !/\p{L}/u.test(password) || !/\p{N}/u.test(password)) {
    throw new AccessError('WEAK_PASSWORD')
  }
  return bcrypt.hash(password, 12)
}

export async function createAdminUser(store: IamStore, registration: AdminRegistration) {
  const { username, name, password } = registration
  const user = await store.createAdmin({ username, name: name?.trim() || username, passwordHash: await hashAdminPassword(password) })
  if (!user) throw new AccessError('USERNAME_TAKEN')
  return user
}

export async function setupAdmin(repository: IamRepository, registration: AdminRegistration, code: string, secret?: string) {
  await repository.transaction(async store => {
    await store.lockSetup()
    if (await store.hasAdmin()) throw new AccessError('SETUP_CLOSED')
    if (!secret || !timingSafeEqual(Buffer.from(digest(secret), 'hex'), Buffer.from(digest(code), 'hex'))) {
      throw new AccessError('WRONG_SETUP_CODE')
    }
    await createAdminUser(store, registration)
  })
}

export function registerAdmin<T>(
  repository: IamRepository,
  registration: AdminRegistration,
  invitation: { token: string; forbidden: boolean } | undefined,
  onCreated: (store: IamStore, user: Awaited<ReturnType<typeof createAdminUser>>) => Promise<T>,
) {
  return repository.transaction(async store => {
    const username = invitation
      ? await consumeInvitation(store, invitation.token, registration.username, invitation.forbidden)
      : registration.username
    return onCreated(store, await createAdminUser(store, { ...registration, username }))
  })
}
