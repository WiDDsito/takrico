import type { EventEmitter } from 'node:events'
import type { Pool } from 'pg'
import type { FastifyInstance, FastifyReply } from 'fastify'
import { preparePickup, type PickupContext, type PickupRequest, type PaymentDetails } from '../application/prepare-pickup.ts'
import { authorizeRole, createIAM, digest } from './iam.ts'
import { object, pickupSchema } from './schemas.ts'

const statuses = ['RECIBIDO','EN_PREPARACION','LISTO_PARA_RECOGER','EN_CAMINO','ENTREGADO']
const mode = { enum: ['pickup','delivery'] }
const uuid = { type: 'string', format: 'uuid' }
const publicFields = 'id AS order_id, status, mode, created_at, updated_at'
type OrderInput = PickupRequest & { customer: string; mode: 'pickup'|'delivery'; address: string; notes: string; request_id: string }
type Pickup = { getContext(): Promise<PickupContext>; transfer: PaymentDetails }

function stream(reply: FastifyReply, events: EventEmitter, room: string, expires?: number) {
  reply.hijack()
  const res = reply.raw
  res.writeHead(200, { 'Content-Type':'text/event-stream', 'Cache-Control':'no-store', 'X-Accel-Buffering':'no' })
  function update() {
    if (!res.write('data: changed\n\n')) res.end()
  }
  const heartbeat = setInterval(() => res.write(': keepalive\n\n'), 15000)
  const expiry = expires && setTimeout(() => res.end(), Math.max(1, expires * 1000 - Date.now()))
  res.once('close', () => {
    clearInterval(heartbeat)
    if (expiry) clearTimeout(expiry)
    events.off(room, update)
    events.off('resync', update)
  })
  events.on(room, update)
  events.on('resync', update)
  update()
}
export function registerOrders(app: FastifyInstance, pool: Pool, events: EventEmitter, iam: ReturnType<typeof createIAM>, pickup: Pickup) {
  app.addHook('onRequest', async (_req, reply) => { reply.header('Cache-Control','no-store') })
  app.post<{ Body: OrderInput }>('/orders', { schema: { body: object({
    ...pickupSchema.properties, request_id: uuid, mode, customer: { type:'string', pattern:'\\S', maxLength:80 },
    address:{ type:'string', maxLength:250 }, notes:{ type:'string', maxLength:400 },
  }) } }, async (req, reply) => {
    const input = req.body
    if (input.mode === 'delivery' && (!input.address.trim() || input.paymentMethod === 'in_store')) {
      return reply.code(400).send({ code:'INVALID_REQUEST' })
    }
    const key = digest(input.request_id)
    const token = Buffer.from(digest('tracking:'+input.request_id),'hex').subarray(0,12).toString('base64url')
    const fingerprint = digest(JSON.stringify([input.mode,input.customer,input.address,input.notes,input.paymentMethod,
      input.items.map(i => [i.productId,i.presentationId,i.quantity,i.expectedPriceCents,i.sauces])]))
    const lookup = () => pool.query('SELECT id,payload_hash,details FROM orders WHERE request_hash=$1',[key])
    let row = (await lookup()).rows[0]
    if (!row) {
      const quote = preparePickup(await pickup.getContext(), input, pickup.transfer)
      if ('code' in quote) return reply.code(409).send(quote)
      const message = quote.message.replace('para recojo:', input.mode === 'delivery' ? 'para delivery:' : 'para recojo:')
      const details = { message, address: input.address, notes: input.notes, payment: quote.payment, whatsappPhone: quote.whatsappPhone }
      const inserted = await pool.query(`INSERT INTO orders(request_hash,payload_hash,tracking_hash,mode,customer,total_cents,details)
        VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(request_hash) DO NOTHING RETURNING id,payload_hash,details`,
        [key,fingerprint,digest(token),input.mode,input.customer,quote.totalCents,details])
      row = inserted.rows[0] ?? (await lookup()).rows[0]
    }
    if (row.payload_hash !== fingerprint) return reply.code(409).send({ code:'REQUEST_CONFLICT' })
    return reply.code(201).send({ order_id:row.id, tracking_token:token, message:row.details.message,
      payment:row.details.payment, whatsappPhone:row.details.whatsappPhone })
  })
  app.register(async publicOrder => {
    publicOrder.addHook<{ Params: { id: string } }>('preHandler', async (req, reply) => {
      const token = req.headers['x-tracking-token']
      const found = typeof token === 'string' && (await pool.query('SELECT 1 FROM orders WHERE id=$1 AND tracking_hash=$2',[req.params.id,digest(token)])).rowCount
      if (!found) return reply.code(404).send({ code:'ORDER_NOT_FOUND' })
    })
    const schema = { params:object({ id:uuid }) }
    publicOrder.get<{Params:{id:string}}>('/:id',{ schema },async req =>
      (await pool.query('SELECT '+publicFields+' FROM orders WHERE id=$1',[req.params.id])).rows[0])
    publicOrder.get<{Params:{id:string}}>('/:id/events',{ schema },async (req,reply) => stream(reply,events,req.params.id))
  }, { prefix:'/orders' })
  app.register(async admin => {
    admin.addHook('onRequest',iam.authenticateJWT)
    const read = authorizeRole(['ADMIN'],'orders:read_all')
    admin.get<{ Querystring:{status?:string; mode?:string; page?:string} }>('/', {
      preHandler:read, schema:{ querystring:{ type:'object', additionalProperties:false, properties:{
        status:{enum:statuses}, mode, page:{type:'string',pattern:'^[0-9]{1,6}$'} } } },
    }, async req => {
      const { status,mode,page } = req.query
      const result = await pool.query('SELECT '+publicFields+`,customer,total_cents::float8,details FROM orders
        WHERE ($1::order_status IS NULL OR status=$1) AND ($2::text IS NULL OR mode=$2)
        ORDER BY created_at DESC,id LIMIT 51 OFFSET $3`,[status,mode,Number(page ?? 0)*50])
      return { orders:result.rows.slice(0,50), more:result.rows.length>50 }
    })
    admin.get('/events',{ preHandler:read },async (req,reply) => stream(reply,events,'all',req.identity!.exp))
    admin.patch<{Params:{id:string};Body:{status:string}}>('/:id/status',{
      preHandler:authorizeRole(['ADMIN'],'orders:update_status'), schema:{ params:object({id:uuid}), body:object({status:{enum:statuses}}) },
    }, async (req,reply) => {
      const result = await pool.query(`UPDATE orders SET status=$2,updated_at=now() WHERE id=$1 AND $2::order_status =
        CASE status WHEN 'RECIBIDO' THEN 'EN_PREPARACION' WHEN 'EN_PREPARACION' THEN
        CASE mode WHEN 'pickup' THEN 'LISTO_PARA_RECOGER' ELSE 'EN_CAMINO' END
        WHEN 'LISTO_PARA_RECOGER' THEN 'ENTREGADO' WHEN 'EN_CAMINO' THEN 'ENTREGADO' END::order_status RETURNING `+publicFields,[req.params.id,req.body.status])
      if (!result.rowCount) return reply.code(409).send({code:'INVALID_TRANSITION'})
      return result.rows[0]
    })
  }, { prefix:'/admin/orders' })
}
