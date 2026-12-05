import { randomBytes } from 'node:crypto'
import { AccessError } from '../domain/iam.ts'
import { digest } from './digest.ts'
import type { IamStore } from './iam-repository.ts'

export const opaqueTokenPattern = '^[a-f0-9]{64}$'
const validToken = new RegExp(opaqueTokenPattern)

export async function createInvitation(store: IamStore, creator: string, email?: string) {
  const token = randomBytes(32).toString('hex')
  const invitation = await store.createInvitation(digest(token), creator, email?.toLowerCase())
  return { ...invitation, token }
}

export async function validateInvitation(store: IamStore, token: string) {
  const invitation = await store.findInvitation(digest(token))
  if (!invitation) throw new AccessError('INVITATION_INVALID')
  return invitation
}

export async function revokeInvitation(store: IamStore, id: string) {
  if (!await store.revokeInvitation(id)) throw new AccessError('INVITATION_INACTIVE')
}

export async function consumeInvitation(store: IamStore, token: string, username: string, forbidden: boolean) {
  const invitation = validToken.test(token) ? await store.consumeInvitation(digest(token)) : null
  if (!invitation || (invitation.email && invitation.email !== username.toLowerCase())) {
    throw new AccessError(forbidden ? 'INVITATION_FORBIDDEN' : 'INVITATION_INVALID')
  }
  return invitation.email ?? username
}
