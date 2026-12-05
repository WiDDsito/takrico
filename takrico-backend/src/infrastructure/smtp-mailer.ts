import nodemailer from 'nodemailer'
import type { RecoveryMailer } from '../application/password-recovery.ts'

interface Options {
  origin: string
  production: boolean
  smtpUrl?: string
  smtpFrom?: string
  adminUsername?: string
  recoveryEmail?: string
  logger: {
    info(message: { link: string }, description: string): void
    error(message: string): void
  }
}

export function smtpMailer(options: Options): RecoveryMailer & { close(): void } {
  const transport = options.smtpUrl ? nodemailer.createTransport(options.smtpUrl) : undefined
  const local = !options.production && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(options.origin).hostname)
  return {
    send(username, token) {
      const link = options.origin + '/admin/reset-password#token=' + token
      const email = username === options.adminUsername && options.recoveryEmail
        ? options.recoveryEmail
        : (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username) ? username : undefined)
      if (transport && email) {
        void transport.sendMail({
          from: options.smtpFrom, to: email, subject: 'Recupera tu acceso a TakRico', text: link,
        }).catch(() => options.logger.error('Error al enviar el correo de recuperación'))
      } else if (local) {
        options.logger.info({ link }, 'Recuperación local de TakRico')
      }
    },
    close() { transport?.close() },
  }
}
