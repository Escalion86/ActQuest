import { getConfiguredMainCodes, normalizeClassicCode, resolveRequiredMainCodesCount } from './classicGameRules.js'
import { classicStageId } from './classicVariants.js'
import { buildLinearTaskSequence, isTaskSequenceCompatibleWithTemplate, normalizeStoredTaskDistributionTemplate, resolveTemplateForTeam, validateTaskDistributionTemplate } from './taskDistribution.js'

const asList = (value) => Array.isArray(value) ? value : []
const outcomes = ['completed', 'timeout', 'captain_failed']

const getRouteGroups = (game, gameTeams) => {
  const tasksCount = game.tasks.length
  if (game.taskDistributionMode !== 'random') {
    return [{ blocks: buildLinearTaskSequence(tasksCount).map((index) => [index]), teams: [] }]
  }

  const gameTemplate = normalizeStoredTaskDistributionTemplate(game.taskDistributionTemplate)
  if (!gameTeams.length) {
    return validateTaskDistributionTemplate(gameTemplate, tasksCount).valid
      ? [{ blocks: gameTemplate, teams: [] }]
      : []
  }

  const groups = new Map()
  for (const team of gameTeams) {
    const { template } = resolveTemplateForTeam({ gameTemplate, gameTeam: team, tasksCount })
    if (!validateTaskDistributionTemplate(template, tasksCount).valid) continue
    const sequence = team.taskSequence
    const hasSequence = sequence != null && (!Array.isArray(sequence) || sequence.length > 0)
    if (hasSequence && !isTaskSequenceCompatibleWithTemplate(sequence, template, tasksCount)) continue

    const blocks = hasSequence ? sequence.map((index) => [index]) : template.map((block) => [...block].sort((a, b) => a - b))
    const key = JSON.stringify(blocks)
    if (!groups.has(key)) groups.set(key, { blocks, teams: [] })
    groups.get(key).teams.push(team.name || String(team.teamId || team._id || 'Без названия'))
  }
  return [...groups.values()]
}

const collectStageRewards = (recordReward, stageIndex, task, contents) => {
  for (const outcome of outcomes) recordReward(stageIndex, task.outcomeRewards?.[outcome])
  for (const { id, content } of contents) {
    for (const outcome of outcomes) recordReward(stageIndex, content.itemRewards?.[outcome])

    const codes = {
      main: getConfiguredMainCodes(content),
      bonus: asList(content.bonusCodes).map((entry) => normalizeClassicCode(entry?.code)),
      penalty: asList(content.penaltyCodes).map((entry) => normalizeClassicCode(entry?.code)),
    }
    for (const reward of asList(content.itemRewards?.codes)) {
      const code = normalizeClassicCode(reward?.code)
      if (!code || !Object.hasOwn(codes, reward.category) || !codes[reward.category].includes(code)) continue
      // Основной код, который сам закрывает этап, не оставляет времени для применения.
      const availableDuring = reward.category !== 'main' || resolveRequiredMainCodesCount(content) > 1
      recordReward(stageIndex, reward.items, availableDuring ? id : undefined)
    }
  }
}

const getRequiredVariantItems = (variant) => {
  const items = new Set(asList(variant.consumeItems).map((cost) => cost?.itemId).filter(Boolean))
  const rules = asList(variant.conditions?.rules)
  const requiresItem = (rule, itemId) => rule?.type === 'item' && !rule.absent && rule.itemId === itemId
  for (const rule of rules) {
    if (rule?.itemId && requiresItem(rule, rule.itemId) &&
      (variant.conditions.mode !== 'any' || rules.every((other) => requiresItem(other, rule.itemId)))) {
      items.add(rule.itemId)
    }
  }
  return items
}

const getRouteAvailability = (blocks, requirement, sources) => {
  const { stageIndex, useStages, needsItemAtStart, variantId } = requirement
  const canReceiveDuring = (index) => {
    if (needsItemAtStart) return false
    const variants = sources.get(index)
    return index === stageIndex && variantId ? variants?.has(variantId) : Boolean(variants?.size)
  }
  let hasEarlierSource = false
  let possible = false

  for (const block of blocks) {
    const isTargetBlock = block.includes(stageIndex)
    const uses = block.filter((index) => useStages.has(index))
    const rewards = block.filter((index) => sources.has(index))
    const receiveDuringUse = uses.some(canReceiveDuring)

    if (isTargetBlock) {
      // Целевой этап может идти первым в своём блоке.
      if (useStages.has(stageIndex) && (hasEarlierSource || canReceiveDuring(stageIndex))) return 'available'
    } else if (uses.length > 0) {
      // Если оба этапа выдают предмет и допускают применение, второй из них подходит при любой перестановке.
      const rewardAndUseStages = rewards.filter((index) => useStages.has(index)).length
      if (hasEarlierSource || receiveDuringUse || rewardAndUseStages > 1) return 'available'
    }

    if (uses.length > 0) {
      possible ||= hasEarlierSource || receiveDuringUse || rewards.some((index) =>
        index !== stageIndex && (uses.length > 1 || uses[0] !== index),
      )
    }
    if (isTargetBlock) break
    hasEarlierSource ||= rewards.length > 0
  }

  return possible ? 'order_risk' : 'too_late'
}

export const getClassicItemRouteWarnings = (game, gameTeams = []) => {
  const tasks = asList(game?.tasks)
  const items = new Map(asList(game?.classicItems).filter((item) => item?.id).map((item) => [item.id, item]))
  if (game?.type !== 'classic' || !tasks.length || !items.size) return []

  const stages = new Map(tasks.map((task, index) => [classicStageId(task, index), index]))
  const triggers = new Map(asList(game.classicTriggers).filter((trigger) => trigger?.id).map((trigger) => [trigger.id, trigger]))
  const stageName = (index) => tasks[index]?.title ? `№${index + 1} «${tasks[index].title}»` : `№${index + 1}`
  const rewardSources = new Map()
  const requirements = []
  const recordReward = (stageIndex, quantities, variantId) => {
    for (const { itemId, quantity } of asList(quantities).filter(Boolean)) {
      if (!items.has(itemId) || !Number.isSafeInteger(quantity) || quantity <= 0) continue
      if (!rewardSources.has(itemId)) rewardSources.set(itemId, new Map())
      const stages = rewardSources.get(itemId)
      if (!stages.has(stageIndex)) stages.set(stageIndex, new Set())
      if (variantId) stages.get(stageIndex).add(variantId)
    }
  }

  const allowedUseStages = new Map()
  for (const item of items.values()) {
    const allowed = asList(item.effect?.allowedStageIds)
    if (!item.effect || !allowed.length) continue
    const useStages = new Set(allowed.map((id) => stages.get(id)).filter((index) => tasks[index] && !tasks[index].canceled))
    allowedUseStages.set(item.id, useStages)
    for (const index of useStages) {
      requirements.push({ itemId: item.id, stageIndex: index, useStages: new Set([index]), label: `для применения на задании ${stageName(index)}` })
    }
  }

  tasks.forEach((task, stageIndex) => {
    if (!task || task.canceled) return
    const stage = stageName(stageIndex)
    const useHere = new Set([stageIndex])
    const variants = task.variantConfig?.enabled ? asList(task.variants).filter((variant) => variant?.id && variant.content) : []
    const contents = [{ id: 'default', content: task }, ...variants]
    collectStageRewards(recordReward, stageIndex, task, contents)

    for (const variant of variants) {
      for (const itemId of getRequiredVariantItems(variant)) {
        if (!items.has(itemId)) continue
        requirements.push({ itemId, stageIndex, useStages: useHere, needsItemAtStart: true, label: `для выбора варианта «${variant.title || variant.id}» на задании ${stage}` })
      }
    }

    for (const { id: variantId, content, title } of contents) {
      const variantLabel = task.variantConfig?.enabled ? ` в варианте «${title || task.variantConfig.title || 'Основное задание'}»` : ''
      for (const { triggerId } of asList(content.triggerBlocks).filter(Boolean)) {
        const trigger = triggers.get(triggerId)
        if (!trigger || !items.has(trigger.itemId) || !['item_granted', 'item_used'].includes(trigger.source)) continue
        const activatesOnUse = trigger.source === 'item_used'
        if (activatesOnUse && !items.get(trigger.itemId).effect) continue
        requirements.push({
          itemId: trigger.itemId,
          stageIndex,
          useStages: (activatesOnUse && allowedUseStages.get(trigger.itemId)) || useHere,
          variantId,
          activatesOnUse,
          label: `для скрытого блока по триггеру «${trigger.title || trigger.id}» на задании ${stage}${variantLabel}`,
        })
      }
    }
  })
  if (!requirements.length) return []

  const routeGroups = getRouteGroups(game, gameTeams)
  const warnings = new Map()
  for (const requirement of requirements) {
    const { itemId, label, activatesOnUse, useStages } = requirement
    const sources = rewardSources.get(itemId) || new Map()
    const prefix = `Предмет «${items.get(itemId).title || itemId}» ${label}`
    const sourceMessage = sources.size > 0
      ? ` ${sources.size > 1 ? 'Источники' : 'Источник'} выдачи — ${[...sources.keys()].map(stageName).join(', ')}.`
      : ''
    const useMessage = activatesOnUse && allowedUseStages.has(itemId) && useStages.size > 0
      ? ` Применение разрешено на ${useStages.size > 1 ? 'заданиях' : 'задании'} ${[...useStages].map(stageName).join(', ')}.`
      : ''
    for (const { blocks, teams } of routeGroups) {
      const availability = getRouteAvailability(blocks, requirement, sources)
      if (availability === 'available') continue

      let message
      if (!sources.size) {
        message = `${prefix} не имеет источника выдачи.`
      } else if (!useStages.size) {
        message = `${prefix} разрешено применять только на отменённых или удалённых заданиях.${sourceMessage}`
      } else if (availability === 'order_risk') {
        message = `${prefix} может быть ${activatesOnUse ? 'выдан или применён' : 'выдан'} слишком поздно из-за случайного порядка.${sourceMessage}${useMessage}`
      } else {
        message = `${prefix} ${activatesOnUse ? 'выдаётся или становится доступен для применения' : 'выдаётся'} позже, чем требуется по маршруту.${sourceMessage}${useMessage}`
      }

      if (!warnings.has(message)) warnings.set(message, new Set())
      for (const team of teams) warnings.get(message).add(team)
    }
  }
  return [...warnings].map(([message, teams]) => teams.size > 0
    ? `${message} ${teams.size === 1 ? 'Команда' : 'Команды'} ${[...teams].map((name) => `«${name}»`).join(', ')}.`
    : message)
}
