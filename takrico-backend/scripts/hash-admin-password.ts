import { hashPassword } from '../src/infrastructure/admin-auth.ts'

let password = ''
process.stdin.setEncoding('utf8')
for await (const chunk of process.stdin) password += chunk
password = password.replace(/\r?\n$/, '')
if (password.length < 12 || password.length > 256) {
  throw new Error('Use a password with between 12 and 256 characters')
}

console.log(await hashPassword(password))
