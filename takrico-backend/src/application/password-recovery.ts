import { randomBytes } from 'node:crypto'
import { AccessError } from '../domain/iam.ts'
import { digest } from './digest.ts'
import type { IamRepository } from './iam-repository.ts'
import { hashAdminPassword } from './register-admin.ts'

export interface RecoveryMailer {
  send(username: string, token: string): void
}

export async function requestPasswordReset(repository: IamRepository, mailer: RecoveryMailer, username: string) {
  const token = randomBytes(32).toString('hex')
  if (await repository.createPasswordReset(username, digest(token))) mailer.send(username, token)
}

export async function resetPassword(repository: IamRepository, token: string, password: string) {
  await repository.transaction(async store => {
    const userId = await store.consumePasswordReset(digest(token))
    if (!userId) throw new AccessError('RESET_INVALID')
    await store.resetPassword(userId, await hashAdminPassword(password))
  })
}
