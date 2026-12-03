import { randomBytes, timingSafeEqual } from 'node:crypto'
import bcrypt from 'bcryptjs'
import nodemailer from 'nodemailer'
import type { FastifyInstance } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { createIAM, authorizeRole, digest } from './iam.ts'
import { object } from './schemas.ts'

const username = {type:'string',maxLength:100,anyOf:[{pattern:'^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$'},{format:'email'}]}
const token = {type:'string',pattern:'^[a-f0-9]{64}$'}
const password = {type:'string',minLength:12,maxLength:72}
const live = 'used_at IS NULL AND expires_at > now()'
const activeInvite = live+' AND NOT revoked'
const fail = (statusCode:number, message:string) => Object.assign(new Error(message),{statusCode, publicCode:message})
async function transaction<T>(pool:Pool, work:(db:PoolClient)=>Promise<T>) {
  const db=await pool.connect()
  try {
    await db.query('BEGIN')
    const result=await work(db)
    await db.query('COMMIT')
    return result
  } catch(error) { await db.query('ROLLBACK'); throw error }
  finally { db.release() }
}
async function passwordHash(value:string) {
  if (bcrypt.truncates(value) || !/\p{L}/u.test(value) || !/\p{N}/u.test(value)) throw fail(400,'WEAK_PASSWORD')
  return bcrypt.hash(value,12)
}
export function registerAccess(app:FastifyInstance,pool:Pool,iam:ReturnType<typeof createIAM>,origin:string) {
  const guard=[iam.authenticateJWT,authorizeRole(['ADMIN'])]
  const mail=process.env.SMTP_URL ? nodemailer.createTransport(process.env.SMTP_URL) : undefined
  const limits=new Map<string,number>()
  const sweep=setInterval(()=>limits.clear(),60000).unref()
  app.addHook('onClose',async()=>{clearInterval(sweep);mail?.close()})
  app.addHook('onRequest',async(req,reply)=>{
    reply.header('Cache-Control','no-store')
    if (!['GET','HEAD'].includes(req.method) && req.headers.origin!==origin) return reply.code(403).send({code:'ORIGIN_FORBIDDEN'})
    if(req.method==='POST' && req.routeOptions.url!=='/api/iam/invitations'){
      const count=(limits.get(req.ip)??0)+1
      limits.set(req.ip,count)
      if(count>30) return reply.code(429).send({code:'RATE_LIMIT'})
    }
  })
  iam.loginRoute(app)
  app.post<{Body:{username:string;password:string;confirmPassword:string}}>('/register', {
    schema:{body:object({username,password,confirmPassword:{type:'string',maxLength:72}})},
    onRequest:async(req,reply)=>{
      if (req.headers['x-invitation-token'] !== undefined) return
      await iam.authenticateJWT(req,reply)
      if (!reply.sent) await authorizeRole(['ADMIN'])(req,reply)
    },
  },async(req,reply)=>{
    const {password,confirmPassword}=req.body
    if (password!==confirmPassword) throw fail(400,'PASSWORD_MISMATCH')
    const session=await transaction(pool,async db=>{
      let name=req.body.username
      const invite=req.headers['x-invitation-token']
      if (invite!==undefined) {
        if(typeof invite!=='string' || !/^[a-f0-9]{64}$/.test(invite)) throw fail(403,'INVALID_CODE')
        const row=(await db.query('UPDATE admin_invitations SET used_at=now() WHERE token_hash=$1 AND '+activeInvite+' RETURNING email',[digest(invite)])).rows[0]
        if(!row || (row.email && row.email!==name.toLowerCase())) throw fail(403,'INVALID_CODE')
        name=row.email??name
      }
      const user=await createUser(db,name,password)
      const generated=await iam.tokenService.generateSession(db,user)
      if(!generated) throw new Error('Session creation failed')
      return generated
    })
    return reply.header('Set-Cookie',session.cookie).code(201).send(session.body)
  })
  app.get('/setup-status',async()=>({requiresSetup:!(await pool.query("SELECT 1 FROM users WHERE role='ADMIN' LIMIT 1")).rowCount}))
  app.post<{Body:{username:string;password:string;code:string}}>('/setup',{schema:{body:object({username,password,code:{type:'string',maxLength:256}})}},async(req,reply)=>{
    await transaction(pool,async db=>{
      await db.query('SELECT pg_advisory_xact_lock(68124071)')
      if((await db.query("SELECT 1 FROM users WHERE role='ADMIN' LIMIT 1")).rowCount) throw fail(403,'SETUP_CLOSED')
      const secret=process.env.ADMIN_SETUP_CODE
      if(!secret || !timingSafeEqual(Buffer.from(digest(secret)),Buffer.from(digest(req.body.code)))) throw fail(403,'INVALID_CODE')
      await createUser(db,req.body.username,req.body.password)
    })
    return reply.code(201).send({created:true})
  })
  app.post<{Body:{email?:string}}>('/invitations',{onRequest:guard,schema:{body:{type:'object',additionalProperties:false,properties:{email:{type:'string',format:'email',maxLength:100}}}}},async(req,reply)=>{
    const value=randomBytes(32).toString('hex')
    const {rows}=await pool.query("INSERT INTO admin_invitations(token_hash,email,created_by,expires_at) VALUES($1,$2,$3,now()+interval '24 hours') RETURNING id,expires_at",[digest(value),req.body.email?.toLowerCase(),req.identity!.id])
    return reply.code(201).send({...rows[0],url:origin+'/admin/invite#token='+value})
  })
  app.get('/invitations',{onRequest:guard},async()=>({invitations:(await pool.query('SELECT id,email,expires_at,used_at,revoked FROM admin_invitations ORDER BY expires_at DESC')).rows}))
  app.delete<{Params:{id:string}}>('/invitations/:id',{onRequest:guard,schema:{params:object({id:{type:'string',format:'uuid'}})}},async(req,reply)=>{
    if(!(await pool.query('UPDATE admin_invitations SET revoked=true WHERE id=$1 AND '+activeInvite,[req.params.id])).rowCount) throw fail(409,'INVALID_CODE')
    return reply.code(204).send()
  })
  app.get<{Params:{token:string}}>('/invitations/validate/:token',{schema:{params:object({token})}},async req=>{
    const row=(await pool.query('SELECT email FROM admin_invitations WHERE token_hash=$1 AND '+activeInvite,[digest(req.params.token)])).rows[0]
    if(!row) throw fail(400,'INVALID_CODE')
    return row
  })
  app.post<{Body:{token:string;username:string;password:string}}>('/invitations/accept',{schema:{body:object({token,username,password})}},async(req,reply)=>{
    await transaction(pool,async db=>{
      const row=(await db.query('UPDATE admin_invitations SET used_at=now() WHERE token_hash=$1 AND '+activeInvite+' RETURNING email',[digest(req.body.token)])).rows[0]
      if(!row || (row.email && row.email!==req.body.username.toLowerCase())) throw fail(400,'INVALID_CODE')
      await createUser(db,row.email??req.body.username,req.body.password)
    })
    return reply.code(201).send({created:true})
  })
  app.post<{Body:{username:string}}>('/forgot-password',{schema:{body:object({username:{type:'string',minLength:1,maxLength:100}})}},async req=>{
    const value=randomBytes(32).toString('hex')
    const result=await pool.query(`INSERT INTO password_reset_tokens(user_id,token_hash,expires_at)
      SELECT id,$2,now()+interval '30 minutes' FROM users WHERE username=$1 AND role='ADMIN' RETURNING user_id`,[req.body.username,digest(value)])
    if(result.rowCount){
      const link=origin+'/admin/reset-password#token='+value
      const recipient=req.body.username===process.env.ADMIN_USERNAME && process.env.ADMIN_RECOVERY_EMAIL
        ? process.env.ADMIN_RECOVERY_EMAIL : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.username) ? req.body.username : undefined
      if(mail && recipient) void mail.sendMail({from:process.env.SMTP_FROM,to:recipient,subject:'Recupera tu acceso a TakRico',text:link}).catch(()=>req.log.error('Error al enviar el correo de recuperación'))
      else if(process.env.NODE_ENV!=='production' && ['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname)) req.log.info({link},'Recuperación local de TakRico')
    }
    return {requested:true}
  })
  app.post<{Body:{token:string;new_password:string}}>('/reset-password',{schema:{body:object({token,new_password:password})}},async(req,reply)=>{
    await transaction(pool,async db=>{
      const hash=digest(req.body.token)
      const user=(await db.query('SELECT u.id FROM users u JOIN password_reset_tokens t ON t.user_id=u.id WHERE token_hash=$1 AND '+live+' FOR UPDATE OF u',[hash])).rows[0]
      if(!user || !(await db.query('UPDATE password_reset_tokens SET used_at=now() WHERE token_hash=$1 AND '+live,[hash])).rowCount) throw fail(400,'INVALID_CODE')
      await db.query('UPDATE users SET password_hash=$2 WHERE id=$1',[user.id,await passwordHash(req.body.new_password)])
      await db.query('UPDATE password_reset_tokens SET used_at=now() WHERE user_id=$1 AND used_at IS NULL',[user.id])
      await db.query('DELETE FROM refresh_sessions WHERE user_id=$1',[user.id])
    })
    return reply.code(204).send()
  })
}
async function createUser(db:PoolClient,name:string,pass:string){
  const result=await db.query("INSERT INTO users(name,username,password_hash,role) VALUES($1,$1,$2,'ADMIN') ON CONFLICT(username) DO NOTHING RETURNING id,password_hash",[name,await passwordHash(pass)])
  if(!result.rowCount) throw fail(409,'USERNAME_TAKEN')
  return result.rows[0]
}
