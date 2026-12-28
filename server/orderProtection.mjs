import { createHash } from 'node:crypto'
import { isIP } from 'node:net'

// Один процесс приложения за прокси, перезаписывающим X-Real-IP.
const attempts = new Map()
const orders = new Map()
const windowMs = 10 * 60_000
const capacity = 20000
const unavailable = { status: 503, error: 'Проверка временно недоступна. Повторите отправку позже.' }
const denied = { status: 403, error: 'Не удалось пройти проверку. Отправьте форму ещё раз.' }

const sweep = setInterval(() => {
  const now = Date.now()
  for (const map of [attempts, orders]) {
    for (const [key, record] of map) if (record.until <= now) map.delete(key)
  }
}, 60000)
sweep.unref()

export function limitOrders(request) {
  const ip = request.headers.get('x-real-ip')
  const key = isIP(ip || '') ? ip : 'unknown'
  const now = Date.now()
  let record = attempts.get(key)
  if (!record || record.until <= now) {
    if (!record && attempts.size >= capacity) return unavailable
    record = { count: 0, until: now + windowMs }
    attempts.set(key, record)
  }
  if (++record.count > 5) return { status: 429, error: 'Слишком много попыток. Попробуйте через 10 минут.' }
  return null
}

export async function verifyOrder(token) {
  const secret = process.env.ORDER_CAPTCHA_SECRET?.trim()
  const site = process.env.NEXT_PUBLIC_ORDER_CAPTCHA_KEY?.trim()
  if (!site && !secret) return null
  if (!site || !secret) return unavailable
  if (typeof token !== 'string' || !token.trim() || token.length > 8192) return denied
  try {
    const response = await fetch('https://smartcaptcha.cloud.yandex.ru/validate', {
      method: 'POST', body: new URLSearchParams({ secret, token }),
      signal: AbortSignal.timeout(5000), cache: 'no-store', redirect: 'error',
    })
    if (!response.ok) return unavailable
    const result = await response.json()
    return result.status === 'ok' && ['actquest.ru', 'www.actquest.ru'].includes(result.host) ? null : denied
  } catch {
    return unavailable
  }
}

export async function saveOnce(model, order) {
  const data = { ...order }
  delete data.createdByUserId
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string') data[key] = value.toLowerCase().replace(/\s+/gu, ' ')
  }
  const key = createHash('sha256').update(JSON.stringify(data)).digest('hex')
  if (orders.get(key)?.until > Date.now()) return null
  if (orders.size >= capacity) throw new Error('Лимит заявок')
  const record = { until: Date.now() + windowMs }
  orders.set(key, record)
  try {
    return await model.create(order)
  } catch (error) {
    if (orders.get(key) === record) orders.delete(key)
    throw error
  }
}
