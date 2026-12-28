import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const fixtures = {
  'next/server': 'export const NextResponse=Response',
  'next-auth': 'export async function getServerSession(){return null}',
  '@server/auth/authOptions': 'export const authOptions={}',
  '@server/serverConstants': 'export const LOCATIONS={krsk:{}}',
  '@helpers/adminEventNotifications': 'export const buildGameOrderSiteEventMessage=()=>""',
  '@helpers/logSiteEvent': 'export default ()=>globalThis.events++',
  '@helpers/phoneInputMask': 'export const normalizePhoneForSubmit=x=>x',
  '@utils/dbConnectGlobal': 'export default async()=>({model:()=>({create:globalThis.saveOrder})})',
}
const hooks = registerHooks({ resolve(name, ctx, next) {
  return Object.hasOwn(fixtures,name) ? {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(fixtures[name])} : next(name,ctx)
}})
process.env.NEXT_PUBLIC_ORDER_CAPTCHA_KEY='site'
process.env.ORDER_CAPTCHA_SECRET='secret'
const { POST } = await import('../app/api/corporate-orders/route.js')
hooks.deregister()
globalThis.events=0
globalThis.saveOrder=async order=>{
  assert.equal(order.captchaToken,undefined)
  return {_id:'id'}
}
globalThis.fetch=async (url,{body})=>{
  assert.equal(url,'https://smartcaptcha.cloud.yandex.ru/validate')
  assert.equal(body.get('secret'),'secret')
  const token=body.get('token')
  if(token==='offline') throw Error()
  return Response.json({status:token==='bad'?'failed':'ok',host:token==='foreign'?'example.org':'actquest.ru'})
}
async function send(ip, captchaToken,comment='') {
  const res=await POST(new Request('https://actquest.ru/api/corporate-orders',{method:'POST',headers:{'x-real-ip':'192.0.2.'+ip},body:JSON.stringify({data:{contactName:'Тест',telegram:'test'+ip,location:'krsk',captchaToken,comment}})}))
  return res.status
}
test('нет подтверждения — нет записи и уведомления',async()=>{
  const before=globalThis.events
  for(const token of [null,'bad','foreign']) assert.equal(await send(1,token),403)
  assert.equal(await send(1,'offline'),503)
  assert.equal(globalThis.events,before)
})
test('параллельный дубль вызывает одно уведомление',async()=>{
  const before=globalThis.events
  assert.deepEqual((await Promise.all([send(2,'one'),send(2,'two')])).sort(),[201,409])
  assert.equal(globalThis.events,before+1)
  assert.equal(await send(2,'three','изменение'),201)
})
test('лимит по адресу не мешает другому клиенту',async()=>{
  for(let i=0;i<5;i++) assert.equal(await send(3,'ok',String(i)),201)
  assert.equal(await send(3,'ok','6'),429)
  assert.equal(await send(4,'ok'),201)
})

test('лимит сбрасывается, дубль снова принимается через 10 минут',async t=>{
  const now=Date.now()
  t.mock.method(Date,'now',()=>now+600001)
  assert.equal(await send(3,'ok','0'),201)
})

test('неполная конфигурация закрывает отправку, без обоих ключей остаётся защита от дублей',async()=>{
  delete process.env.ORDER_CAPTCHA_SECRET
  try {
    assert.equal(await send(5,'ok'),503)
    delete process.env.NEXT_PUBLIC_ORDER_CAPTCHA_KEY
    assert.equal(await send(5,null),201)
    assert.equal(await send(5,null),409)
  } finally {
    process.env.ORDER_CAPTCHA_SECRET='secret'
    process.env.NEXT_PUBLIC_ORDER_CAPTCHA_KEY='site'
  }
})
