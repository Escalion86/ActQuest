import { isTechnicalTask, normalizeClassicCode } from './classicGameRules.js'

const codeFields = [
  ['bonusCodes', 'bonus'],
  ['penaltyCodes', 'penalty'],
]

const trimText = (value) => typeof value === 'string' ? value.trim() : ''

const readSeconds = (value) =>
  typeof value === 'number' || (typeof value === 'string' && value.trim())
    ? Number(value)
    : NaN

export const normalizeGameCodes = (value) => Object.fromEntries(
  codeFields.map(([field, kind]) => [field, (Array.isArray(value?.[field]) ? value[field] : [])
    .map((item, index) => {
      const seconds = readSeconds(item?.[kind])
      return {
        key: trimText(item?.key) || `${kind}-${index}`,
        code: trimText(item?.code),
        [kind]: Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : 0,
        description: trimText(item?.description),
      }
    })]),
)

const getTaskCodes = (task) => [
  ...(!isTechnicalTask(task) && Array.isArray(task?.codes) ? task.codes : []),
  ...codeFields.flatMap(([field]) =>
    Array.isArray(task?.[field]) ? task[field].map((item) => item?.code) : [],
  ),
]

const getTaskCodeLabels = (tasks, classicTriggers) => {
  const labels = new Map()
  let timeCodeLabel = null
  const addLabel = (code, label) => {
    if (!code) return
    if (!labels.has(code)) labels.set(code, new Set())
    labels.get(code).add(label)
  }
  const register = (task, label) => {
    for (const code of getTaskCodes(task)) {
      addLabel(normalizeClassicCode(code), label)
    }
    if (!timeCodeLabel && !isTechnicalTask(task) && normalizeClassicCode(task?.codes?.[0]) === '[time]') {
      timeCodeLabel = label
    }
  }
  for (const [index, task] of (Array.isArray(tasks) ? tasks : []).entries()) {
    const taskTitle = trimText(task?.title)
    const taskLabel = `задании №${index + 1}${taskTitle ? ` «${taskTitle}»` : ''}`
    register(task, `в ${taskLabel}`)
    for (const [variantIndex, variant] of (Array.isArray(task?.variants) ? task.variants : []).entries()) {
      const variantLabel = trimText(variant?.title)
      register(
        variant?.content,
        `в варианте ${variantLabel ? `«${variantLabel}»` : `№${variantIndex + 1}`} задания №${index + 1}`,
      )
    }
  }
  for (const [index, trigger] of (Array.isArray(classicTriggers) ? classicTriggers : []).entries()) {
    if (trigger?.source === 'code') {
      addLabel(normalizeClassicCode(trigger.code), `в триггере «${trigger.title || index + 1}»`)
    }
  }
  return { labels, timeCodeLabel }
}

const formatLocations = new Intl.ListFormat('ru', { style: 'long', type: 'conjunction' })

export const getGameCodesConflicts = ({ tasks, gameCodes, classicTriggers } = {}) => {
  const codes = new Map()
  for (const [field] of codeFields) {
    const items = gameCodes?.[field]
    for (const item of Array.isArray(items) ? items : []) {
      const text = trimText(item?.code)
      const code = normalizeClassicCode(text)
      if (!code) continue
      const first = codes.get(code)
      codes.set(code, { text: first?.text ?? text, count: (first?.count ?? 0) + 1 })
    }
  }

  const conflicts = new Map()
  if (!codes.size) return conflicts
  const { labels, timeCodeLabel } = getTaskCodeLabels(tasks, classicTriggers)
  for (const [code, { text, count }] of codes) {
    const messages = []
    if (count > 1) {
      messages.push(`Код на всю игру «${text}» указан несколько раз.`)
    }
    if (labels.has(code)) {
      const locations = formatLocations.format(labels.get(code))
      messages.push(`Критическая ошибка. Код на всю игру «${text}» уже используется ${locations}.`)
    } else if (timeCodeLabel && /^(?:[01]\d|2[0-3])[0-5]\d$/.test(code)) {
      messages.push(`Код на всю игру «${text}» может совпасть с кодом времени ${timeCodeLabel}.`)
    }
    if (messages.length) conflicts.set(code, messages)
  }
  return conflicts
}

export const getGameCodesValidationErrors = ({ type, tasks, gameCodes, classicTriggers } = {}) => {
  if (gameCodes === undefined) return []
  if (!gameCodes || typeof gameCodes !== 'object' || Array.isArray(gameCodes) ||
    codeFields.some(([field]) => gameCodes[field] !== undefined && !Array.isArray(gameCodes[field]))) {
    return ['Некорректный список бонусных и штрафных кодов на всю игру.']
  }

  const normalized = normalizeGameCodes(gameCodes)
  if (!normalized.bonusCodes.length && !normalized.penaltyCodes.length) return []
  if (type !== 'classic') {
    return ['Бонусные и штрафные коды на всю игру доступны только для классических игр.']
  }

  const errors = [...getGameCodesConflicts({ tasks, gameCodes, classicTriggers }).values()].flat()
  const usedKeys = new Set()
  for (const [field, kind] of codeFields) {
    for (const [index, item] of normalized[field].entries()) {
      const label = `${kind === 'bonus' ? 'Бонусный' : 'Штрафной'} код на всю игру №${index + 1}`
      const seconds = readSeconds(gameCodes[field]?.[index]?.[kind])
      if (!item.code) {
        errors.push(`${label}: введите код.`)
      }
      if (!Number.isSafeInteger(seconds) || seconds < 0) {
        errors.push(`${label}: укажите целое число секунд не меньше нуля.`)
      }
      if (usedKeys.has(item.key)) {
        errors.push(`${label}: идентификатор уже используется другим кодом.`)
      }
      usedKeys.add(item.key)
    }
  }
  return errors
}
