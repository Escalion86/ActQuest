import { getText, Node } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'

const DEFAULT_LABEL = 'Показать содержимое'
const UNTITLED_ATTRIBUTE = 'data-aq-spoiler-untitled'
const BODY_SELECTOR = ':scope > .aq-task-spoiler__body'

const createSpoilerNodeView = ({ node, editor, view, getPos }) => {
  const document = view.dom.ownerDocument
  const dom = document.createElement('details')
  dom.className = 'aq-task-spoiler'

  const summary = document.createElement('summary')
  summary.contentEditable = 'false'

  const label = document.createElement('label')
  label.className = 'aq-task-spoiler__editor-title'
  label.contentEditable = 'false'
  const caption = document.createElement('span')
  caption.textContent = 'Заголовок спойлера'
  const input = document.createElement('input')
  input.type = 'text'
  input.placeholder = 'Необязательно'
  label.append(caption, input)

  const contentDOM = document.createElement('div')
  contentDOM.className = 'aq-task-spoiler__body'
  dom.append(summary, label, contentDOM)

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
    label.hidden = !editable
    dom.open = editable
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
      return summary.contains(event.target) || label.contains(event.target)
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

  addCommands() {
    return {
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
