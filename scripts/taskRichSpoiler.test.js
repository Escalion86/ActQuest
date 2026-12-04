import assert from 'node:assert/strict'
import test from 'node:test'
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { TaskSpoiler } from '../components/cabinet/task-rich-editor/taskSpoilerExtension.js'
import { normalizeComparableRichText, stripHtmlToPlainText } from '../components/modals/game-edit/sharedHelpers.js'
import sanitize from '../helpers/sanitize.js'

const spoilerBody =
  '<div class="aq-task-spoiler__body"><p><strong>Код</strong></p><img src="https://example.com/photo.jpg" alt="Станция" /></div>'
const spoilerHtml = (summary) =>
  `<p>Вступление</p><details class="aq-task-spoiler">${summary}${spoilerBody}</details><p>Продолжение</p>`

test('очистка сохраняет спойлер с заголовком и без него, его содержимое и соседние абзацы', () => {
  for (const summary of [
    '<summary>Материалы &amp; подсказки</summary>',
    '<summary data-aq-spoiler-untitled="true">Показать содержимое</summary>',
  ]) {
    const html = spoilerHtml(summary)
    assert.equal(sanitize(html), html)
    assert.equal(normalizeComparableRichText(html, stripHtmlToPlainText(html)), html)
  }
})

const makeEditor = (content) => new Editor({
  element: null,
  extensions: [StarterKit, TaskSpoiler],
  content: { type: 'doc', content },
})

test('вставка спойлера сохраняет окружающий текст и переводит курсор внутрь блока', (t) => {
  const editor = makeEditor([
    { type: 'paragraph', content: [{ type: 'text', text: 'НачалоКонец' }] },
  ])
  t.after(() => editor.destroy())
  editor.commands.setTextSelection(7)

  assert.equal(editor.commands.insertTaskSpoiler(), true)
  const { doc, selection } = editor.state
  assert.equal(doc.childCount, 3)
  assert.equal(doc.child(0).textContent, 'Начало')
  assert.equal(doc.child(1).type.name, 'taskSpoiler')
  assert.equal(doc.child(2).textContent, 'Конец')
  assert.equal(selection.$from.node(-1), doc.child(1))
})

test('при оборачивании выделения сохраняются блоки и форматирование', (t) => {
  const editor = makeEditor([
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Код' }] },
    { type: 'paragraph', content: [{ type: 'text', text: '42', marks: [{ type: 'bold' }] }] },
  ])
  t.after(() => editor.destroy())
  const original = editor.state.doc.content
  editor.commands.setTextSelection({ from: 1, to: 8 })

  assert.equal(editor.commands.insertTaskSpoiler(), true)
  assert.equal(editor.state.doc.firstChild.type.name, 'taskSpoiler')
  assert.ok(editor.state.doc.firstChild.content.eq(original))
})

test('очистка удаляет состояние раскрытия и неподдерживаемые атрибуты спойлера', () => {
  const html =
    '<details class="aq-task-spoiler other" open ontoggle="unexpected"><summary data-other="unexpected" onclick="unexpected">Заголовок</summary><p>Код</p></details>'
  assert.equal(
    sanitize(html),
    '<details class="aq-task-spoiler"><summary>Заголовок</summary><p>Код</p></details>',
  )
})
