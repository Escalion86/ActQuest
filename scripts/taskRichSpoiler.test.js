import assert from 'node:assert/strict'
import test from 'node:test'
import { Editor } from '@tiptap/core'
import Image from '@tiptap/extension-image'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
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

const makeEditor = (content, extensions = []) => new Editor({
  element: null,
  extensions: [StarterKit, TaskSpoiler, ...extensions],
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

test('снятие обрамления оставляет содержимое спойлера на месте с форматированием и медиа', (t) => {
  const before = { type: 'paragraph', content: [{ type: 'text', text: 'Вступление' }] }
  const after = { type: 'paragraph', content: [{ type: 'text', text: 'Продолжение' }] }
  const contents = [
    { type: 'paragraph', content: [{ type: 'text', text: 'Код', marks: [{ type: 'bold' }] }] },
    { type: 'image', attrs: { src: 'https://example.com/photo.jpg', alt: 'Станция' } },
    { type: 'taskSpoiler', attrs: { title: 'Вложенный спойлер' }, content: [after] },
  ]
  const spoiler = { type: 'taskSpoiler', attrs: { title: 'Подсказка' }, content: contents }
  const editor = makeEditor([before, spoiler, after], [Image])
  t.after(() => editor.destroy())
  const original = editor.state.doc

  assert.equal(editor.commands.unwrapTaskSpoiler(0), false)
  assert.ok(editor.state.doc.eq(original))
  assert.equal(editor.commands.unwrapTaskSpoiler(original.firstChild.nodeSize), true)
  const expected = editor.schema.nodeFromJSON({ type: 'doc', content: [before, ...contents, after] })
  assert.ok(editor.state.doc.eq(expected))
  assert.ok(editor.state.selection.$from.parent.eq(expected.child(1)))
})

test('копирование изнутри спойлера сохраняет выделение без обрамления', (t) => {
  const editor = makeEditor([
    {
      type: 'taskSpoiler',
      attrs: { title: 'Подсказка' },
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Код', marks: [{ type: 'bold' }] }] },
        { type: 'image', attrs: { src: 'https://example.com/photo.jpg' } },
        { type: 'paragraph', content: [{ type: 'text', text: 'Станция' }] },
      ],
    },
    { type: 'paragraph', content: [{ type: 'text', text: 'Продолжение' }] },
  ], [Image])
  t.after(() => editor.destroy())
  const { doc } = editor.state
  const spoiler = doc.firstChild
  const { transformCopied, clipboardTextSerializer } = editor.extensionManager.plugins
    .find(({ props }) => props.transformCopied).props
  const copyText = (selection) => clipboardTextSerializer(transformCopied(selection.content()), {
    state: { doc, schema: editor.schema, selection },
  })

  const bodySelection = TextSelection.create(doc, 2, spoiler.nodeSize - 2)
  const body = transformCopied(bodySelection.content())
  assert.ok(body.content.eq(spoiler.content))
  assert.deepEqual([body.openStart, body.openEnd], [1, 1])
  assert.deepEqual(copyText(bodySelection).split(/\n+/), ['Код', 'Станция'])

  const partialSelection = TextSelection.create(doc, 3, 4)
  const partial = transformCopied(partialSelection.content())
  assert.equal(partial.content.firstChild.type.name, 'paragraph')
  assert.equal(partial.content.firstChild.textContent, 'о')
  assert.equal(partial.content.firstChild.firstChild.marks[0].type.name, 'bold')
  assert.equal(copyText(partialSelection), 'о')

  const mediaSelection = NodeSelection.create(doc, spoiler.firstChild.nodeSize + 1)
  assert.equal(copyText(mediaSelection), '')

  const entireSelection = NodeSelection.create(doc, 0)
  const entire = entireSelection.content()
  assert.equal(transformCopied(entire), entire)
  assert.match(copyText(entireSelection), /^Подсказка\n/)
  const crossing = TextSelection.create(doc, 2, spoiler.nodeSize + 3).content()
  assert.equal(transformCopied(crossing), crossing)
  const outside = TextSelection.create(doc, spoiler.nodeSize + 1, spoiler.nodeSize + 3)
  assert.equal(copyText(outside), 'Пр')
})

test('очистка удаляет состояние раскрытия и неподдерживаемые атрибуты спойлера', () => {
  const html =
    '<details class="aq-task-spoiler other" open ontoggle="unexpected"><summary data-other="unexpected" onclick="unexpected">Заголовок</summary><p>Код</p></details>'
  assert.equal(
    sanitize(html),
    '<details class="aq-task-spoiler"><summary>Заголовок</summary><p>Код</p></details>',
  )
})
