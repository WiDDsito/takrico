import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { SalesReport } from '../src/application/order-repository.ts'

// Run against a disposable, open store loaded with db/seed-example.sql.
test('order isolation, SSE, both fulfillment paths, idempotency and IAM rotation', {
  skip: !process.env.TRACKING_TEST_ORIGIN, timeout: 20000,
}, async t => {
  const origin = process.env.TRACKING_TEST_ORIGIN!
  const adminOrigin = process.env.TRACKING_TEST_ADMIN_ORIGIN ?? origin
  const call = (path:string, method='GET', body?:unknown, headers:Record<string,string>={}) =>
    fetch(origin+'/api'+path,{method,signal:t.signal,
      headers:{origin:adminOrigin,...(body ? {'Content-Type':'application/json'} : {}),...headers},
      body:body ? JSON.stringify(body) : undefined})
  const input = { customer:'Prueba', request_id:randomUUID(), address:'', notes:'', mode:'pickup', paymentMethod:'yape',
    items:[{productId:'chaufa-pollo',presentationId:'personal',quantity:1,expectedPriceCents:1600,sauces:[]}] }
  const first = await call('/orders','POST',input)
  assert.equal(first.status,201)
  const order = await first.json()
  const retry = await (await call('/orders','POST',input)).json()
  assert.equal(retry.order_id,order.order_id)
  assert.equal(retry.short_code,order.short_code)
  assert.match(order.short_code,/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/)
  assert.equal((await call('/orders','POST',{...input,customer:'Otro'})).status,409)
  const second = await (await call('/orders','POST',{...input,mode:'delivery',address:'Referencia',request_id:randomUUID()})).json()
  const path = '/orders/'+order.order_id
  const tracking = {'x-tracking-token':order.tracking_token}
  const legacy = await call(path,'GET',undefined,tracking)
  assert.equal(legacy.status,200)
  assert.deepEqual(Object.keys(await legacy.json()).sort(), ['created_at', 'mode', 'order_id', 'status', 'updated_at'])
  const shortPaths = [order.short_code, 'tkr-' + order.short_code.toLowerCase()].map(code => '/orders/track/' + code)
  for (const shortPath of shortPaths) {
    const response = await call(shortPath)
    assert.equal(response.status,200)
    const view = await response.json()
    assert.deepEqual(Object.keys(view).sort(), ['created_at', 'mode', 'order_id', 'short_code', 'status', 'updated_at'])
    assert.equal(view.order_id,order.order_id)
    assert.equal(view.short_code,order.short_code)
  }
  assert.equal((await call(path+'/events','GET',undefined,{'x-tracking-token':second.tracking_token})).status,404)
  assert.equal((await call('/admin/orders/events')).status,401)
  const manualInput = { mode:'delivery', customer:'  Registro manual  ', summary:'  1 chaufa  ', address:'  Calle 1  ',
    total_cents:1600, notes:'  Tocar el timbre  ' }
  assert.equal((await call('/admin/orders/manual','POST',manualInput)).status,401)
  const login = await call('/auth/login','POST',{username:process.env.TRACKING_TEST_USER,password:process.env.TRACKING_TEST_PASSWORD})
  assert.equal(login.status,200)
  const cookieHeader = login.headers.get('set-cookie')!
  assert.match(cookieHeader,/HttpOnly; Secure; SameSite=Strict/)
  const cookie = cookieHeader.split(';')[0]!
  const auth = {authorization:'Bearer '+(await login.json()).accessToken}
  const advance = (id:string,status:string) => call('/admin/orders/'+id+'/status','PATCH',{status},auth)
  const clientStream = await call(path+'/events','GET',undefined,tracking)
  const adminStream = await call('/admin/orders/events','GET',undefined,auth)
  const shortStreams = await Promise.all(shortPaths.map(shortPath => call(shortPath+'/events')))
  const readers = [adminStream,clientStream,...shortStreams].map(response => {
    assert.equal(response.status,200)
    assert.match(response.headers.get('content-type') ?? '',/^text\/event-stream/)
    return response.body!.getReader()
  })
  try {
    for (const reader of readers) assert.match(new TextDecoder().decode((await reader.read()).value),/data: changed/)
    const manualResponse = await call('/admin/orders/manual','POST',manualInput,auth)
    assert.equal(manualResponse.status,201)
    const manual = await manualResponse.json()
    assert.match(manual.short_code,/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/)
    assert.match(new TextDecoder().decode((await readers[0]!.read()).value),/data: changed/)
    const publicResponse = await call('/orders/track/'+manual.short_code)
    assert.equal(publicResponse.status,200)
    const manualView = await publicResponse.json()
    assert.equal(manualView.status,'RECIBIDO')
    assert.equal(manualView.order_id,manual.order_id)
    const manualList = await (await call('/admin/orders?status=RECIBIDO&mode=delivery','GET',undefined,auth)).json()
    const saved = manualList.orders.find((item:{order_id:string}) => item.order_id === manual.order_id)
    assert.equal(saved.short_code,manual.short_code)
    assert.equal(saved.customer,'Registro manual')
    assert.equal(saved.total_cents,1600)
    assert.deepEqual(saved.details,{message:'1 chaufa', address:'Calle 1', notes:'Tocar el timbre', payment:null, whatsappPhone:''})
    assert.equal((await advance(order.order_id,'ENTREGADO')).status,409)
    assert.equal((await advance(order.order_id,'EN_PREPARACION')).status,200)
    for (const reader of readers) assert.match(new TextDecoder().decode((await reader.read()).value),/data: changed/)
    assert.equal((await advance(order.order_id,'EN_CAMINO')).status,409)
    assert.equal((await advance(order.order_id,'LISTO_PARA_RECOGER')).status,200)
    assert.equal((await advance(order.order_id,'ENTREGADO')).status,200)
    for (const stage of ['EN_PREPARACION','EN_CAMINO','ENTREGADO']) assert.equal((await advance(second.order_id,stage)).status,200)
    const queue = await call('/admin/orders?status=active','GET',undefined,auth)
    assert.equal(queue.status,200)
    const active = (await queue.json()).orders as { order_id:string; created_at:string; status:string }[]
    assert.ok(active.some(item => item.order_id === manual.order_id))
    assert.ok(active.every(item => item.status !== 'ENTREGADO'))
    assert.deepEqual(active.map(item => item.created_at), active.map(item => item.created_at).sort())
    const list = await (await call('/admin/orders?status=ENTREGADO&mode=delivery','GET',undefined,auth)).json()
    assert.ok(list.orders.some((item:{order_id:string}) => item.order_id===second.order_id))
    for (const [period, bucketFormat] of [
      ['day', /^\d{2}:00$/], ['week', /^\d{4}-\d{2}-\d{2}$/],
      ['month', /^\d{4}-\d{2}-\d{2}$/], ['year', /^\d{4}-\d{2}$/],
    ] as const) {
      const response = await call('/admin/orders/sales?period='+period,'GET',undefined,auth)
      assert.equal(response.status,200)
      const report: SalesReport = await response.json()
      assert.equal(report.period,period)
      const delivered = new Set(report.orders.map(item => item.order_id))
      assert.ok(delivered.has(order.order_id) && delivered.has(second.order_id))
      assert.ok(!delivered.has(manual.order_id))
      assert.equal(report.total_cents,report.orders.reduce((sum,item) => sum + item.total_cents,0))
      assert.equal(report.total_cents,report.pickup_cents + report.delivery_cents)
      assert.equal(report.orders_count,report.orders.length)
      assert.equal(report.avg_ticket_cents,Math.round(report.total_cents / report.orders_count))
      assert.equal(report.buckets.reduce((sum,bucket) => sum + bucket.total_cents,0),report.total_cents)
      assert.ok(report.buckets.every(bucket => bucketFormat.test(bucket.label)))
    }
    const refresh = await call('/auth/refresh','POST',undefined,{cookie})
    assert.equal(refresh.status,200)
    assert.equal((await call('/auth/refresh','POST',undefined,{cookie})).status,401)
    const rotatedCookie = refresh.headers.get('set-cookie')!.split(';')[0]!
    assert.equal((await call('/auth/logout','POST',undefined,{cookie:rotatedCookie})).status,204)
    assert.equal((await call('/admin/orders','GET',undefined,auth)).status,401)
  } finally {
    await Promise.all(readers.map(reader => reader.cancel()))
  }
})
