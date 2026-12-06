import assert from 'node:assert/strict'
import test from 'node:test'
import { getGameCodesConflicts, getGameCodesValidationErrors, normalizeGameCodes } from '../helpers/gameCodes.js'
import { sanitizeCabinetGameForViewer } from '../helpers/cabinetGameVisibility.js'
import sanitizeGameForPublicRead from '../helpers/sanitizeGameForPublicRead.js'

const bonus = (code, key = 'bonus-1') => ({ key, code, bonus: 120, description: '' })

test('загрузка игры без общих кодов возвращает пустые списки', () => {
  assert.deepEqual(normalizeGameCodes(), { bonusCodes: [], penaltyCodes: [] })
  assert.deepEqual(getGameCodesValidationErrors({ type: 'classic' }), [])
})

test('общий код проверяется против кодов заданий, вариантов и триггеров без учёта регистра', () => {
  const game = {
    type: 'classic',
    tasks: [
      { title: 'Вход', codes: ['BASE'] },
      {
        title: 'Тайник',
        bonusCodes: [{ code: 'base' }],
        variants: [{ title: 'Альтернатива', content: { penaltyCodes: [{ code: ' Variant ' }] } }],
      },
    ],
    classicTriggers: [{ source: 'code', title: 'Тайник', code: 'trigger' }],
    gameCodes: { bonusCodes: [bonus('base', '1'), bonus('VARIANT', '2'), bonus(' Trigger ', '3')] },
  }
  const conflicts = getGameCodesConflicts(game)
  assert.match(conflicts.get('base')[0], /^Критическая ошибка.*в задании №1 «Вход» и в задании №2 «Тайник»/)
  assert.match(conflicts.get('variant')[0], /^Критическая ошибка.*в варианте «Альтернатива» задания №2/)
  assert.match(conflicts.get('trigger')[0], /в триггере «Тайник»/)
  assert.deepEqual(getGameCodesValidationErrors(game), [...conflicts.values()].flat())

  const fixedGame = { ...game, gameCodes: { bonusCodes: [bonus('unique')] } }
  assert.equal(getGameCodesConflicts(fixedGame).size, 0)
  assert.deepEqual(getGameCodesValidationErrors(fixedGame), [])
})

test('общие коды требуют уникального значения и целого времени в секундах', () => {
  const gameCodes = {
    bonusCodes: [bonus('CODE')],
    penaltyCodes: [{ key: 'penalty-1', code: ' code ', penalty: 0.5 }],
  }
  assert.match(getGameCodesValidationErrors({ type: 'classic', gameCodes }).join(' '), /указан несколько раз.*целое число секунд/)
  assert.match(getGameCodesValidationErrors({ type: 'photo', gameCodes })[0], /только для классических игр/)
})

test('коды времени конфликтуют только с общими кодами, которые могут совпасть с временем', () => {
  const gameCodes = { bonusCodes: [bonus('0130')] }
  assert.deepEqual(getGameCodesValidationErrors({ type: 'classic', gameCodes, tasks: [] }), [])
  assert.match(getGameCodesValidationErrors({ type: 'classic', gameCodes, tasks: [{ codes: ['[time]'] }] })[0], /кодом времени/)
  assert.deepEqual(getGameCodesValidationErrors({ type: 'classic', gameCodes: { bonusCodes: [bonus('0190')] }, tasks: [{ codes: ['[time]'] }] }), [])
})

test('секретные коды видны в кабинете организатора и скрыты в публичных данных', () => {
  const game = { type: 'classic', gameCodes: { bonusCodes: [bonus('SECRET')] } }
  assert.equal(sanitizeGameForPublicRead(game, { canViewRestrictedGameInfo: true }).gameCodes, undefined)
  assert.equal(sanitizeCabinetGameForViewer(game, { canViewRestrictedGameInfo: false }).gameCodes, undefined)
  assert.equal(sanitizeCabinetGameForViewer(game, { canViewRestrictedGameInfo: true }).gameCodes.bonusCodes[0].code, 'SECRET')
})
