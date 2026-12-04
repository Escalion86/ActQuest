import test from 'node:test'
import assert from 'node:assert/strict'
import {
  hasMeaningfulRichMarkup,
  hasRichMarkupForValidation,
  normalizeComparableRichText,
} from '../components/modals/game-edit/sharedHelpers.js'

test('изменение только цвета текста подсказки сохраняется', () => {
  const plainText = 'Подсказка'
  const oldHtml = '<p><span style="color:rgb(1, 28, 41)">Подсказка</span></p>'
  const newHtml = '<p><span style="color:rgb(255, 255, 255)">Подсказка</span></p>'

  assert.notEqual(
    normalizeComparableRichText(oldHtml, plainText),
    normalizeComparableRichText(newHtml, plainText),
  )
  assert.equal(normalizeComparableRichText(newHtml, plainText), newHtml)
  assert.notEqual(
    normalizeComparableRichText(newHtml, plainText),
    normalizeComparableRichText('<p>Подсказка</p>', plainText),
  )
})

test('стили абзаца и шрифта не теряются при сравнении', () => {
  assert.equal(hasMeaningfulRichMarkup('<p style="text-align:center">Текст</p>'), true)
  assert.equal(hasMeaningfulRichMarkup('<p><span style="font-family:Inter">Текст</span></p>'), true)
})

test('пустые структурные обёртки не считаются форматированием', () => {
  assert.equal(normalizeComparableRichText('<p><span>Подсказка</span></p>', 'Подсказка'), '')
})

test('редактор отличает пустой спойлер от вкладок и медиа внутри спойлера', () => {
  const spoiler = '<details class="aq-task-spoiler"><summary data-aq-spoiler-untitled="true">Показать содержимое</summary><div class="aq-task-spoiler__body"><p></p></div></details>'
  const media = '<img src="https://example.com/photo.jpg">'
  const tabs = '<div class="aq-task-tabs" data-aq-tabs="true"><div class="aq-task-tabs__panels"><div class="aq-task-tabs__panel" data-aq-tab="true"><p></p></div></div></div>'

  assert.equal(hasRichMarkupForValidation(spoiler), false)
  assert.equal(hasRichMarkupForValidation(spoiler.replace('<p></p>', media)), true)
  assert.equal(hasRichMarkupForValidation(tabs), true)
  assert.equal(normalizeComparableRichText(spoiler, ''), spoiler)
})
