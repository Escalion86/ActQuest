import test from 'node:test'
import assert from 'node:assert/strict'

import {
  formatGameOrderPhone,
  getGameOrderMessengerHrefs,
  getGameOrderPhoneHref,
  getGameOrderTelegramHref,
} from '../helpers/gameOrderContacts.js'

test('formatGameOrderPhone adds plus before numeric phone', () => {
  assert.equal(formatGameOrderPhone('71234567890'), '+71234567890')
  assert.equal(formatGameOrderPhone('+71234567890'), '+71234567890')
})

test('getGameOrderPhoneHref uses normalized tel link', () => {
  assert.equal(getGameOrderPhoneHref('71234567890'), 'tel:+71234567890')
  assert.equal(getGameOrderPhoneHref(''), '')
})

test('ссылки на мессенджеры используют номер заявки с кодом страны', () => {
  for (const phone of [
    '79123456789',
    '+7 (912) 345-67-89',
    '8 912 345 67 89',
    '9123456789',
  ]) {
    assert.deepEqual(getGameOrderMessengerHrefs(phone), {
      telegram: 'tg://resolve?phone=79123456789',
      whatsapp: 'https://wa.me/79123456789',
    })
  }
})

test('без полного номера заявки ссылки на мессенджеры не создаются', () => {
  for (const phone of [null, '', '  ', '@actquest', '+7 912', '791234567890']) {
    assert.equal(getGameOrderMessengerHrefs(phone), null)
  }
})

test('контакт Telegram открывает профиль через общий deep link', () => {
  assert.equal(getGameOrderTelegramHref('@actquest'), 'tg://resolve?domain=actquest')
  assert.equal(getGameOrderTelegramHref('actquest'), 'tg://resolve?domain=actquest')
  assert.equal(
    getGameOrderTelegramHref('https://t.me/actquest'),
    'tg://resolve?domain=actquest',
  )
  assert.equal(getGameOrderTelegramHref(''), '')
})
