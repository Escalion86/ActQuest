import { getText, getTextBetween, getTextSerializersFromSchema, Node } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { Slice } from '@tiptap/pm/model'
import { Plugin, Selection, TextSelection } from '@tiptap/pm/state'

const DEFAULT_LABEL = 'Показать содержимое'
const UNTITLED_ATTRIBUTE = 'data-aq-spoiler-untitled'
const BODY_SELECTOR = ':scope > .aq-task-spoiler__body'
let nextSpoilerViewId = 0

const createSpoilerNodeView = ({ node, editor, view, getPos }) => {
  const document = view.dom.ownerDocument
  const dom = document.createElement('details')
  dom.className = 'aq-task-spoiler'

  const summary = document.createElement('summary')
  summary.contentEditable = 'false'

  const tools = document.createElement('div')
  tools.className = 'aq-task-spoiler__editor-tools'
  tools.contentEditable = 'false'
  const row = document.createElement('div')
  row.className = 'aq-task-spoiler__editor-row'

  const label = document.createElement('label')
  label.className = 'aq-task-spoiler__editor-title'
  const caption = document.createElement('span')
  caption.textContent = 'Заголовок спойлера'
  const input = document.createElement('input')
  input.type = 'text'
  input.placeholder = 'Необязательно'
  label.append(caption, input)

  const createAction = (text, danger = false) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'aq-task-spoiler__action'
    if (danger) button.classList.add('aq-task-spoiler__action--danger')
    button.textContent = text
    return button
  }

  const removeButton = createAction('Удалить спойлер', true)
  const confirmation = document.createElement('div')
  confirmation.className = 'aq-task-spoiler__confirmation'
  confirmation.id = `aq-task-spoiler-confirmation-${++nextSpoilerViewId}`
  removeButton.setAttribute('aria-controls', confirmation.id)
  const message = document.createElement('span')
  message.id = `${confirmation.id}-message`
  message.textContent = 'Убрать спойлер? Содержимое останется в тексте задания.'
  const cancelButton = createAction('Отмена')
  const confirmButton = createAction('Убрать спойлер', true)
  cancelButton.setAttribute('aria-describedby', message.id)
  confirmButton.setAttribute('aria-describedby', message.id)
  confirmation.append(message, cancelButton, confirmButton)
  row.append(label, removeButton)
  tools.append(row, confirmation)

  const contentDOM = document.createElement('div')
  contentDOM.className = 'aq-task-spoiler__body'
  dom.append(summary, tools, contentDOM)

  const setConfirmation = (open) => {
    confirmation.hidden = !open
    removeButton.setAttribute('aria-expanded', String(open))
  }

  const cancelRemoval = () => {
    setConfirmation(false)
    removeButton.focus()
  }

  removeButton.addEventListener('click', () => {
    if (!editor.isEditable) return
    setConfirmation(confirmation.hidden)
    if (!confirmation.hidden) cancelButton.focus()
  })
  cancelButton.addEventListener('click', cancelRemoval)
  confirmButton.addEventListener('click', () => {
    if (editor.isEditable && editor.commands.unwrapTaskSpoiler(getPos())) {
      view.focus()
    }
  })
  tools.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || confirmation.hidden) return
    event.preventDefault()
    event.stopPropagation()
    cancelRemoval()
  })

  const syncTitle = (title) => {
    if (input.value !== title) input.value = title
    summary.textContent = title.trim() || DEFAULT_LABEL
  }

  let wasEditable
  const syncEditable = () => {
    const editable = editor.isEditable
    if (wasEditable === editable) return
    wasEditable = editable
    summary.hidden = editable
    tools.hidden = !editable
    dom.open = editable
    setConfirmation(false)
  }

  input.addEventListener('input', () => {
    if (!editor.isEditable) return
    const position = getPos()
    if (typeof position === 'number') {
      view.dispatch(view.state.tr.setNodeAttribute(position, 'title', input.value))
    }
  })
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) event.preventDefault()
  })

  syncTitle(node.attrs.title)
  syncEditable()
  editor.on('transaction', syncEditable)

  return {
    dom,
    contentDOM,
    update(nextNode) {
      if (nextNode.type !== node.type) return false
      if (nextNode.attrs.title !== node.attrs.title) {
        syncTitle(nextNode.attrs.title)
      }
      node = nextNode
      return true
    },
    stopEvent(event) {
      return summary.contains(event.target) || tools.contains(event.target)
    },
    ignoreMutation(mutation) {
      return mutation.type !== 'selection' && !contentDOM.contains(mutation.target)
    },
    destroy() {
      editor.off('transaction', syncEditable)
    },
  }
}

export const TaskSpoiler = Node.create({
  name: 'taskSpoiler',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      title: {
        default: '',
        rendered: false,
        parseHTML: (element) => {
          const summary = element.firstElementChild
          if (summary?.tagName !== 'SUMMARY') return ''
          if (summary.getAttribute(UNTITLED_ATTRIBUTE) === 'true') {
            return ''
          }
          return summary.textContent.trim()
        },
      },
    }
  },

  parseHTML() {
    return [{
      tag: 'details.aq-task-spoiler',
      getAttrs: (element) => (element.querySelector(BODY_SELECTOR) ? null : false),
      contentElement: BODY_SELECTOR,
    }]
  },

  renderHTML({ node }) {
    const title = node.attrs.title.trim()
    return [
      'details', { class: 'aq-task-spoiler' },
      ['summary', title ? {} : { [UNTITLED_ATTRIBUTE]: 'true' }, title || DEFAULT_LABEL],
      ['div', { class: 'aq-task-spoiler__body' }, 0],
    ]
  },

  renderText({ node, options }) {
    return [node.attrs.title.trim(), getText(node, options)].filter(Boolean).join('\n')
  },

  addNodeView() {
    return createSpoilerNodeView
  },

  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        transformCopied: (slice) => {
          let { content, openStart, openEnd } = slice
          let copied = slice

          // Узел, открытый с обеих сторон, содержит выделение, но сам не выделен целиком.
          while (openStart > 0 && openEnd > 0 && content.childCount === 1) {
            const node = content.firstChild
            content = node.content
            openStart -= 1
            openEnd -= 1
            if (node.type === this.type) copied = new Slice(content, openStart, openEnd)
          }

          return copied
        },
        clipboardTextSerializer: (slice, view) => {
          const { doc, schema, selection } = view.state
          const { $from, to, ranges } = selection
          const options = { textSerializers: getTextSerializersFromSchema(schema) }

          for (let depth = $from.sharedDepth(to); depth > 0; depth -= 1) {
            if ($from.node(depth).type === this.type) {
              return getText(doc.copy(slice.content), options)
            }
          }

          return getTextBetween(doc, {
            from: Math.min(...ranges.map((range) => range.$from.pos)),
            to: Math.max(...ranges.map((range) => range.$to.pos)),
          }, options)
        },
      },
    })]
  },

  addCommands() {
    return {
      unwrapTaskSpoiler: (position) => ({ dispatch, tr }) => {
        if (!Number.isInteger(position) || position < 0 || position >= tr.doc.content.size) {
          return false
        }
        const spoiler = tr.doc.nodeAt(position)
        if (spoiler?.type !== this.type) return false

        const start = tr.doc.resolve(position)
        const index = start.index()
        if (!start.parent.canReplace(index, index + 1, spoiler.content)) return false

        if (dispatch) {
          closeHistory(tr).replaceWith(position, position + spoiler.nodeSize, spoiler.content)
          tr.setSelection(Selection.near(tr.doc.resolve(position))).scrollIntoView()
        }
        return true
      },
      insertTaskSpoiler: () => ({ commands, dispatch, state, tr }) => {
        if (!tr.selection.empty) return commands.wrapIn(this.name)
        if (!dispatch) return true

        const paragraph = state.schema.nodes.paragraph
        const spoiler = this.type.create(null, paragraph.create())
        tr.replaceSelectionWith(spoiler)
        let position
        tr.doc.descendants((node, pos) => {
          if (node === spoiler) position = pos
          return position === undefined
        })
        if (position === undefined) return false

        // Оставляем абзац для продолжения текста, если спойлер вставлен последним.
        const end = tr.doc.resolve(position + spoiler.nodeSize)
        const index = end.index()
        if (index === end.parent.childCount && end.parent.canReplaceWith(index, index, paragraph)) {
          tr.insert(end.pos, paragraph.create())
        }
        tr.setSelection(TextSelection.create(tr.doc, position + 2)).scrollIntoView()
        return true
      },
    }
  },
})
