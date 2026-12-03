import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'

// Run against a disposable, open store loaded with db/seed-example.sql.
test('order isolation, SSE, both fulfillment paths, idempotency and IAM rotation', {
  skip: !process.env.TRACKING_TEST_ORIGIN, timeout: 20000,
}, async () => {
  const origin = process.env.TRACKING_TEST_ORIGIN!
  const call = (path:string, method='GET', body?:unknown, headers:Record<string,string>={}) =>
    fetch(origin+'/api'+path,{method,headers:{origin,...(body ? {'Content-Type':'application/json'} : {}),...headers},
      body:body ? JSON.stringify(body) : undefined})
  const input = { customer:'Prueba', request_id:randomUUID(), address:'', notes:'', mode:'pickup', paymentMethod:'yape',
    items:[{productId:'chaufa-pollo',presentationId:'personal',quantity:1,expectedPriceCents:1600,sauces:[]}] }
  const first = await call('/orders','POST',input)
  assert.equal(first.status,201)
  const order = await first.json()
  assert.equal((await (await call('/orders','POST',input)).json()).order_id,order.order_id)
  assert.equal((await call('/orders','POST',{...input,customer:'Otro'})).status,409)
  const second = await (await call('/orders','POST',{...input,mode:'delivery',address:'Referencia',request_id:randomUUID()})).json()
  const path = '/orders/'+order.order_id
  const tracking = {'x-tracking-token':order.tracking_token}
  assert.equal((await call(path,'GET',undefined,tracking)).status,200)
  assert.equal((await call(path+'/events','GET',undefined,{'x-tracking-token':second.tracking_token})).status,404)
  assert.equal((await call('/admin/orders/events')).status,401)
  const login = await call('/auth/login','POST',{username:process.env.TRACKING_TEST_USER,password:process.env.TRACKING_TEST_PASSWORD})
  assert.equal(login.status,200)
  const cookieHeader = login.headers.get('set-cookie')!
  assert.match(cookieHeader,/HttpOnly; Secure; SameSite=Strict/)
  const cookie = cookieHeader.split(';')[0]!
  const auth = {authorization:'Bearer '+(await login.json()).accessToken}
  const advance = (id:string,status:string) => call('/admin/orders/'+id+'/status','PATCH',{status},auth)
  const clientStream = await call(path+'/events','GET',undefined,tracking)
  const adminStream = await call('/admin/orders/events','GET',undefined,auth)
  const readers = [clientStream,adminStream].map(response => response.body!.getReader())
  try {
    for (const reader of readers) assert.match(new TextDecoder().decode((await reader.read()).value),/data: changed/)
    assert.equal((await advance(order.order_id,'ENTREGADO')).status,409)
    assert.equal((await advance(order.order_id,'EN_PREPARACION')).status,200)
    for (const reader of readers) assert.match(new TextDecoder().decode((await reader.read()).value),/data: changed/)
    assert.equal((await advance(order.order_id,'EN_CAMINO')).status,409)
    assert.equal((await advance(order.order_id,'LISTO_PARA_RECOGER')).status,200)
    assert.equal((await advance(order.order_id,'ENTREGADO')).status,200)
    for (const stage of ['EN_PREPARACION','EN_CAMINO','ENTREGADO']) assert.equal((await advance(second.order_id,stage)).status,200)
    const list = await (await call('/admin/orders?status=ENTREGADO&mode=delivery','GET',undefined,auth)).json()
    assert.ok(list.orders.some((item:{order_id:string}) => item.order_id===second.order_id))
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
