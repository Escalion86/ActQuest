import getTelegramUserHref from './getTelegramUserHref.js'
import { normalizePhoneForSubmit } from './phoneInputMask.js'

const normalizeContactValue = (value) =>
  typeof value === 'string' ? value.trim() : ''

export const formatGameOrderPhone = (phone) => {
  const normalized = normalizeContactValue(phone)
  if (!normalized) {
    return ''
  }
  return normalized.startsWith('+') ? normalized : `+${normalized}`
}

export const getGameOrderPhoneHref = (phone) => {
  const formatted = formatGameOrderPhone(phone)
  return formatted ? `tel:${formatted.replace(/[^\d+]/g, '')}` : ''
}

export const getGameOrderMessengerHrefs = (phone) => {
  const compact = normalizeContactValue(phone).replace(/[\s().-]/g, '')
  if (!/^(?:\+?7|8)?\d{10}$/.test(compact)) {
    return null
  }

  const digits = normalizePhoneForSubmit(compact)
  return {
    telegram: getTelegramUserHref(digits, { type: 'phone' }),
    whatsapp: `https://wa.me/${digits}`,
  }
}

export const getGameOrderTelegramHref = (telegram) => {
  const normalized = normalizeContactValue(telegram)
  if (!normalized) {
    return ''
  }
  return getTelegramUserHref(normalized)
}
