import { execFileSync } from 'node:child_process'
import { Pool } from 'pg'
import { createAdminUser } from '../src/application/register-admin.ts'
import { AccessError } from '../src/domain/iam.ts'
import { postgresIamRepository } from '../src/infrastructure/postgres-iam-repository.ts'

const { DATABASE_URL, ADMIN_USERNAME, ADMIN_NAME } = process.env
if (!DATABASE_URL) throw new Error('Falta DATABASE_URL en .env.')
if (!ADMIN_USERNAME?.trim() || ADMIN_USERNAME.length > 100) throw new Error('Configura ADMIN_USERNAME (1 a 100 caracteres).')

let password = process.env.ADMIN_PASSWORD
if (!password && process.stdin.isTTY) {
  process.stderr.write('Nueva contraseña para ' + ADMIN_USERNAME + ' (mínimo 12 caracteres, máximo 72 bytes): ')
  try {
    password = execFileSync('/bin/bash', ['-c', 'IFS= read -rs value && printf "%s" "$value"'], {
      stdio: ['inherit', 'pipe', 'inherit'], encoding: 'utf8',
    })
  } finally {
    process.stderr.write('\n')
  }
}
if (!password) throw new Error('Configura ADMIN_PASSWORD o ejecuta el seed en una terminal interactiva.')
const registration = { username: ADMIN_USERNAME, name: ADMIN_NAME, password }

const pool = new Pool({ connectionString: DATABASE_URL, keepAlive: true, connectionTimeoutMillis: 10_000 })
try {
  await postgresIamRepository(pool).transaction(async store => {
    await store.lockSetup()
    await createAdminUser(store, registration)
  })
  console.log('Administrador creado.')
} catch (error) {
  if (!(error instanceof AccessError)) throw error
  if (error.reason === 'USERNAME_TAKEN') console.log('El usuario ya existe.')
  else if (error.reason === 'WEAK_PASSWORD') {
    throw new Error('ADMIN_PASSWORD requiere al menos 12 caracteres, letras y números, y un máximo de 72 bytes.')
  } else throw error
} finally {
  await pool.end()
}
