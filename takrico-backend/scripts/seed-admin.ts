import { Pool } from 'pg'
import bcrypt from 'bcryptjs'
import { execFileSync } from 'node:child_process'

const { DATABASE_URL, ADMIN_USERNAME } = process.env
if (!DATABASE_URL) throw new Error('Falta DATABASE_URL en .env.')
if (!ADMIN_USERNAME?.trim() || ADMIN_USERNAME.length > 100) throw new Error('Configura ADMIN_USERNAME (1 a 100 caracteres).')
let password = process.env.ADMIN_PASSWORD
if (!password && process.stdin.isTTY) {
  process.stderr.write('Nueva contraseña para ' + ADMIN_USERNAME + ' (mínimo 12 caracteres, máximo 72 bytes): ')
  try {
    password = execFileSync('/bin/bash', ['-c', 'IFS= read -rs value && printf "%s" "$value"'], {
      stdio: ['inherit', 'pipe', 'inherit'], encoding: 'utf8',
    })
  } finally { process.stderr.write('\n') }
}
if (!password || password.length < 12 || bcrypt.truncates(password)) {
  throw new Error('ADMIN_PASSWORD requiere al menos 12 caracteres y un máximo de 72 bytes.')
}
const pool = new Pool({ connectionString: DATABASE_URL })
try {
  const result = await pool.query(
    "INSERT INTO users(username,password_hash,role) VALUES ($1,$2,'ADMIN') ON CONFLICT(username) DO NOTHING",
    [ADMIN_USERNAME, await bcrypt.hash(password, 12)],
  )
  console.log(result.rowCount ? 'Administrador creado.' : 'El usuario ya existe.')
} finally {
  await pool.end()
}
