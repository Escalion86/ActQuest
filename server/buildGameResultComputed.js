import getSecondsBetween from '../helpers/getSecondsBetween.js'
import { toStringId } from '../helpers/idAndDate.js'
import {
  getGamePrequels,
  getGameTeamPrequelProgresses,
} from '../helpers/normalizePrequel.js'
import { getTeamTaskSequence } from '../helpers/taskDistribution.js'
import { normalizeClassicCode } from '../helpers/classicGameRules.js'
import { isTimeAddingForTask as matchesTaskTimeAdding } from '../helpers/taskTimeAdjustments.js'
import { getTimeAddingSeconds } from '../helpers/taskTimeAdjustments.js'
import { getClassicItemStage, getVirtualMainCodesCount } from '../helpers/classicItemProgress.js'
import { getTaskDurationSeconds } from '../helpers/taskTiming.js'

const secondsToTime = (sec) => {
  const numeric = Number(sec)
  if (!Number.isFinite(numeric)) {
    return null
  }

  const abs = Math.abs(Math.round(numeric))
  const hours = Math.floor(abs / 3600)
  const minutes = Math.floor((abs % 3600) / 60)
  const seconds = abs % 60
  const prefix = numeric < 0 ? '-' : ''
  const pad = (value) => String(value).padStart(2, '0')
  return `${prefix}${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
}

const isNumeric = (value) => typeof value === 'number' && Number.isFinite(value)

const toDate = (value) => {
  if (!value) {
    return null
  }

  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

const sortByOptionalNumber = (first, second, key) => {
  const a = first?.[key]
  const b = second?.[key]

  const aNumeric = isNumeric(a)
  const bNumeric = isNumeric(b)

  if (aNumeric && bNumeric) {
    return a - b
  }
  if (aNumeric && !bNumeric) {
    return -1
  }
  if (!aNumeric && bNumeric) {
    return 1
  }
  return 0
}

const UNFINISHED_TASK_STATUSES = new Set([
  'not_started',
  'in_progress',
  'stopped',
])

const isUnfinishedTaskEntry = (entry) => {
  if (entry?.isFailedTask) return true
  const status = typeof entry?.status === 'string' ? entry.status.trim() : ''
  if (UNFINISHED_TASK_STATUSES.has(status)) {
    return true
  }

  return !isNumeric(entry?.seconds)
}

const compareTaskBoardEntries = (first, second) => {
  const firstUnfinished = isUnfinishedTaskEntry(first)
  const secondUnfinished = isUnfinishedTaskEntry(second)

  if (firstUnfinished !== secondUnfinished) {
    return firstUnfinished ? 1 : -1
  }

  if (!firstUnfinished) {
    const compare = sortByOptionalNumber(first, second, 'seconds')
    if (compare !== 0) {
      return compare
    }
  }

  return String(first?.teamName || '').localeCompare(
    String(second?.teamName || ''),
    'ru',
  )
}

const isCaptainForceClueAdding = (item) => {
  const source = typeof item?.source === 'string' ? item.source.trim() : ''
  const name = typeof item?.name === 'string' ? item.name.trim() : ''
  return source === 'captain_force_clue' ||
    (source !== 'game_code' && name.startsWith('Досрочная подсказка'))
}

const hasTimeAddingTaskBinding = (item) => {
  const hasTaskId = typeof item?.taskId === 'string' && item.taskId.trim()
  const hasTaskIndex = Number.isInteger(Number(item?.taskIndex))
  return Boolean(hasTaskId || hasTaskIndex)
}

const normalizeTimeAddingScope = (item) => {
  const rawScope = typeof item?.scope === 'string' ? item.scope.trim() : ''
  if (isCaptainForceClueAdding(item) && hasTimeAddingTaskBinding(item)) {
    return 'task_elapsed'
  }
  if (rawScope === 'task_elapsed') return 'task_elapsed'
  if (rawScope === 'total_adjustment') return 'total_adjustment'
  return 'total_adjustment'
}

const shouldShowTimeAddingInAdjustments = (item) => {
  const scope = normalizeTimeAddingScope(item)
  if (isCaptainForceClueAdding(item)) return false
  if (scope === 'total_adjustment') return true
  if (typeof item?.showInAdjustments === 'boolean') {
    return item.showInAdjustments
  }
  return !isCaptainForceClueAdding(item)
}

const isTimeAddingForTask = (item, taskIndex, task) => {
  return matchesTaskTimeAdding(item, taskIndex, task)
}

const getTaskElapsedAdjustmentSeconds = (gameTeam, taskIndex, task, now = new Date()) => {
  const addings = Array.isArray(gameTeam?.timeAddings)
    ? gameTeam.timeAddings
    : []

  return addings.reduce((sum, item) => {
    if (normalizeTimeAddingScope(item) !== 'task_elapsed') return sum
    if (!isTimeAddingForTask(item, taskIndex, task)) return sum
    const seconds = getTimeAddingSeconds(item, now)
    return Number.isFinite(seconds) ? sum + Math.round(seconds) : sum
  }, 0)
}

const buildTaskDurations = (gameTeam, game) => {
  const tasksCount = Array.isArray(game?.tasks) ? game.tasks.length : 0
  const startTime = Array.isArray(gameTeam?.startTime) ? gameTeam.startTime : []
  const endTime = Array.isArray(gameTeam?.endTime) ? gameTeam.endTime : []
  const taskFailures = Array.isArray(gameTeam?.taskFailures)
    ? gameTeam.taskFailures
    : []
  const activeStep = Number.isInteger(gameTeam?.activeNum)
    ? gameTeam.activeNum
    : 0
  const taskSequence = getTeamTaskSequence(game, gameTeam)
  const completedTaskIndexes = new Set(
    taskSequence.slice(0, Math.max(activeStep, 0)),
  )
  const activeTaskIndex =
    activeStep >= 0 && activeStep < taskSequence.length
      ? taskSequence[activeStep]
      : null

  const result = []

  for (let index = 0; index < tasksCount; index += 1) {
    const taskDuration = getTaskDurationSeconds(game, game.tasks[index])
    const isFailedByDecision = taskFailures.some(
      (item) => Number(item?.taskIndex) === index && item?.failedAt,
    )

    const taskElapsedAdjustmentSeconds = getTaskElapsedAdjustmentSeconds(
      gameTeam,
      index,
      Array.isArray(game?.tasks) ? game.tasks[index] : null,
      endTime[index] || game.dateEndFact || new Date(),
    )
    const applyTaskElapsedAdjustment = (seconds) =>
      Math.max(0, taskDuration > 0 ? Math.min(taskDuration, seconds + taskElapsedAdjustmentSeconds) : seconds + taskElapsedAdjustmentSeconds)

    if (completedTaskIndexes.has(index)) {
      if (!endTime[index]) {
        result.push(taskDuration)
      } else {
        result.push(
          applyTaskElapsedAdjustment(
            getSecondsBetween(startTime[index], endTime[index]),
          ),
        )
      }
      continue
    }

    if (activeTaskIndex === index) {
      if (isFailedByDecision) {
        result.push(taskDuration)
        continue
      }
      // На перерыве шаг ещё текущий, но задание уже выполнено.
      if (toDate(startTime[index]) && toDate(endTime[index])) {
        result.push(applyTaskElapsedAdjustment(
          getSecondsBetween(startTime[index], endTime[index]),
        ))
        continue
      }
      result.push('[не завершено]')
      continue
    }

    result.push('[не начато]')
  }

  return result
}

const getPhotoTaskChecks = (gameTeam, taskIndex) => {
  const photos = Array.isArray(gameTeam?.photos) ? gameTeam.photos : []
  const taskPhotos = photos[taskIndex]
  const checksRaw = taskPhotos?.checks

  if (checksRaw && typeof checksRaw.get === 'function') {
    const checksObject = {}
    Array.from(checksRaw.entries()).forEach(([key, value]) => {
      checksObject[String(key)] = Boolean(value)
    })
    return checksObject
  }

  if (checksRaw && typeof checksRaw === 'object') {
    return Object.keys(checksRaw).reduce((acc, key) => {
      acc[key] = Boolean(checksRaw[key])
      return acc
    }, {})
  }

  return {}
}

const getTaskPenaltyAndBonus = (task, gameTeam, taskIndex) => {
  const findedPenaltyCodes = Array.isArray(gameTeam?.findedPenaltyCodes)
    ? gameTeam.findedPenaltyCodes
    : []
  const findedBonusCodes = Array.isArray(gameTeam?.findedBonusCodes)
    ? gameTeam.findedBonusCodes
    : []

  const penaltyFoundOnTask = Array.isArray(findedPenaltyCodes[taskIndex])
    ? findedPenaltyCodes[taskIndex]
    : []
  const bonusFoundOnTask = Array.isArray(findedBonusCodes[taskIndex])
    ? findedBonusCodes[taskIndex]
    : []

  const penaltyCodes = Array.isArray(task?.penaltyCodes)
    ? task.penaltyCodes
    : []
  const bonusCodes = Array.isArray(task?.bonusCodes) ? task.bonusCodes : []
  const normalizedPenaltyCodesFound = new Set(
    penaltyFoundOnTask.map(normalizeClassicCode).filter(Boolean),
  )
  const normalizedBonusCodesFound = new Set(
    bonusFoundOnTask.map(normalizeClassicCode).filter(Boolean),
  )

  const penaltyItems = penaltyCodes
    .filter((item) =>
      normalizedPenaltyCodesFound.has(normalizeClassicCode(item?.code)),
    )
    .map((item) => ({
      type: 'penalty',
      seconds: Number(item?.penalty) || 0,
      description:
        typeof item?.description === 'string' ? item.description : '',
      code: item?.code || '',
    }))
    .filter((item) => item.seconds > 0)

  const bonusItems = bonusCodes
    .filter((item) =>
      normalizedBonusCodesFound.has(normalizeClassicCode(item?.code)),
    )
    .map((item) => ({
      type: 'bonus',
      seconds: Number(item?.bonus) || 0,
      description:
        typeof item?.description === 'string' ? item.description : '',
      code: item?.code || '',
    }))
    .filter((item) => item.seconds > 0)

  const penaltySeconds = penaltyItems.reduce(
    (acc, item) => acc + item.seconds,
    0,
  )
  const bonusSeconds = bonusItems.reduce((acc, item) => acc + item.seconds, 0)

  return {
    penaltyItems,
    bonusItems,
    penaltySeconds,
    bonusSeconds,
  }
}

const getWrongCodePenalty = (game, gameTeam, taskIndex) => {
  const manyCodesPenalty = Array.isArray(game?.manyCodesPenalty)
    ? game.manyCodesPenalty
    : null

  if (!manyCodesPenalty || manyCodesPenalty.length < 2) {
    return 0
  }

  const maxCodes = Number(manyCodesPenalty[0]) || 0
  const penaltyForMaxCodes = Number(manyCodesPenalty[1]) || 0
  if (maxCodes <= 0 || penaltyForMaxCodes <= 0) {
    return 0
  }

  const wrongCodes = Array.isArray(gameTeam?.wrongCodes)
    ? gameTeam.wrongCodes
    : []
  const wrongCodesOnTask = Array.isArray(wrongCodes[taskIndex])
    ? wrongCodes[taskIndex]
    : []

  if (wrongCodesOnTask.length < maxCodes) {
    return 0
  }

  return Math.floor(wrongCodesOnTask.length / maxCodes) * penaltyForMaxCodes
}

const getPrequelResult = (game, gameTeam) => {
  const prequels = getGamePrequels(game)
  const progresses = getGameTeamPrequelProgresses(gameTeam, prequels)
  const enabledPrequels = prequels.filter((item) => item.enabled)

  if (enabledPrequels.length === 0) {
    return {
      enabled: false,
      bonusItems: [],
      penaltyItems: [],
      wrongLimitPenaltyItems: [],
      storyEffects: [],
      bonusValue: 0,
      penaltyValue: 0,
      wrongPenaltyValue: 0,
      items: [],
    }
  }

  const progress = {
    appliedAdjustments: progresses.flatMap((item) =>
      item.appliedAdjustments.map((adjustment) => ({
        ...adjustment,
        prequelId: item.prequelId,
        prequelTitle:
          prequels.find((prequel) => prequel.id === item.prequelId)?.title || '',
      })),
    ),
    appliedStoryEffects: progresses.flatMap((item) => item.appliedStoryEffects),
  }

  const bonusItems = progress.appliedAdjustments
    .filter((item) => item?.type === 'bonus')
    .map((item) => ({
      ...item,
      value: Number(item?.value) || 0,
    }))

  const penaltyItems = progress.appliedAdjustments
    .filter(
      (item) => item?.type === 'penalty' && item?.source !== 'wrong_attempts_limit',
    )
    .map((item) => ({
      ...item,
      value: Number(item?.value) || 0,
    }))

  const wrongLimitPenaltyItems = progress.appliedAdjustments
    .filter(
      (item) => item?.type === 'penalty' && item?.source === 'wrong_attempts_limit',
    )
    .map((item) => ({
      ...item,
      value: Number(item?.value) || 0,
    }))

  const storyEffects = Array.isArray(progress?.appliedStoryEffects)
    ? progress.appliedStoryEffects
    : []

  return {
    enabled: true,
    bonusItems,
    penaltyItems,
    wrongLimitPenaltyItems,
    storyEffects,
    bonusValue: bonusItems.reduce((acc, item) => acc + (Number(item.value) || 0), 0),
    penaltyValue: penaltyItems.reduce(
      (acc, item) => acc + (Number(item.value) || 0),
      0,
    ),
    wrongPenaltyValue: wrongLimitPenaltyItems.reduce(
      (acc, item) => acc + (Number(item.value) || 0),
      0,
    ),
    items: enabledPrequels.map((prequel) => {
      const itemProgress = progresses.find((item) => item.prequelId === prequel.id)
      const adjustments = itemProgress?.appliedAdjustments || []
      return {
        prequelId: prequel.id,
        title: prequel.title,
        completedAt: itemProgress?.completedAt || null,
        bonusItems: adjustments.filter((item) => item.type === 'bonus'),
        penaltyItems: adjustments.filter((item) => item.type === 'penalty'),
        storyEffects: itemProgress?.appliedStoryEffects || [],
      }
    }),
  }
}

const buildEmptyTeamResult = (team, game) => {
  const tasks = Array.isArray(game?.tasks) ? game.tasks : []
  const teamId = toStringId(team?._id ?? team?.id) || ''

  const taskResults = tasks.map((task, taskIndex) => ({
    taskIndex,
    taskTitle: typeof task?.title === 'string' ? task.title : '',
    isBonusTask: Boolean(task?.isBonusTask),
    canceled: Boolean(task?.canceled),
    status: 'not_started',
    raw: '[не начато]',
    seconds: null,
    normalizedSeconds: task?.isBonusTask || task?.canceled ? 0 : getTaskDurationSeconds(game, task),
    taskDurationSeconds: getTaskDurationSeconds(game, task),
    penaltySeconds: 0,
    bonusSeconds: 0,
    manyWrongCodePenaltySeconds: 0,
    adjustments: [],
    display: '[не начато]',
  }))

  const baseSeconds = taskResults.reduce((acc, taskResult) => {
    if (taskResult.isBonusTask || taskResult.canceled) {
      return acc
    }
    return acc + taskResult.normalizedSeconds
  }, 0)
  const prequelResult = getPrequelResult(game, null)

  return {
    teamId,
    teamName:
      typeof team?.name === 'string' && team.name.trim()
        ? team.name.trim()
        : 'Без названия',
    baseSeconds,
    baseDisplay: '[стоп игра]',
    hasStopGame: true,
    failurePenaltySeconds: 0,
    codePenaltySeconds: 0,
    codeBonusSeconds: 0,
    manyWrongCodePenaltySeconds: 0,
    prequelBonusSeconds: prequelResult.bonusValue,
    prequelPenaltySeconds: prequelResult.penaltyValue,
    prequelWrongPenaltySeconds: prequelResult.wrongPenaltyValue,
    addingsSeconds: 0,
    addings: [],
    finalSeconds:
      baseSeconds +
      prequelResult.penaltyValue +
      prequelResult.wrongPenaltyValue -
      prequelResult.bonusValue,
    finalDisplay:
      secondsToTime(
        baseSeconds +
          prequelResult.penaltyValue +
          prequelResult.wrongPenaltyValue -
          prequelResult.bonusValue,
      ) || '00:00:00',
    taskResults,
    taskSequence: tasks.map((_, taskIndex) => taskIndex),
    prequel: prequelResult,
    place: null,
  }
}

const buildTeamResult = (team, gameTeam, game) => {
  game = resolveClassicGame(game, gameTeam)
  if (!gameTeam) {
    return buildEmptyTeamResult(team, game)
  }

  const tasks = Array.isArray(game?.tasks) ? game.tasks : []
  const taskFailurePenalty = Number(game?.taskFailurePenalty) || 0
  const taskSequence = getTeamTaskSequence(game, gameTeam)
  const durations = buildTaskDurations(gameTeam, game)

  let baseSeconds = 0
  let failurePenaltySeconds = 0
  let codePenaltySeconds = 0
  let codeBonusSeconds = 0
  let manyWrongCodePenaltySeconds = 0
  let hasStopGame = false
  const prequelResult = getPrequelResult(game, gameTeam)

  const taskResults = tasks.map((task, taskIndex) => {
    const taskDuration = getTaskDurationSeconds(game, task)
    const raw = durations[taskIndex] ?? '[не начато]'
    const numericDuration = isNumeric(raw) ? raw : null
    const isCanceled = Boolean(task?.canceled)
    const isBonusTask = Boolean(task?.isBonusTask)
    const shouldCountInTotals = !isCanceled && !isBonusTask
    const failedByDecision = (gameTeam.taskFailures || []).some((failure) => Number(failure.taskIndex) === taskIndex && failure.failedAt)
    const isFailedTask = Boolean(failedByDecision || (!gameTeam.endTime?.[taskIndex] && numericDuration !== null))

    const normalizedSeconds = shouldCountInTotals
      ? numericDuration === null
        ? taskDuration
        : numericDuration
      : 0

    if (shouldCountInTotals) {
      baseSeconds += normalizedSeconds
    }

    let status = 'completed'
    if (raw === '[не начато]') {
      status = 'not_started'
      hasStopGame = true
    } else if (raw === '[не завершено]') {
      status = 'in_progress'
      hasStopGame = true
    } else if (numericDuration === null) {
      status = 'stopped'
      hasStopGame = true
    }

    let taskFailurePenaltySeconds = 0
    if (
      shouldCountInTotals &&
      (isFailedTask || numericDuration === null || (taskDuration > 0 && normalizedSeconds >= taskDuration))
    ) {
      taskFailurePenaltySeconds = taskFailurePenalty
      failurePenaltySeconds += taskFailurePenaltySeconds
    }

    const codeResult = getTaskPenaltyAndBonus(task, gameTeam, taskIndex)
    const wrongCodePenaltySeconds = getWrongCodePenalty(
      game,
      gameTeam,
      taskIndex,
    )

    codePenaltySeconds += codeResult.penaltySeconds
    codeBonusSeconds += codeResult.bonusSeconds
    manyWrongCodePenaltySeconds += wrongCodePenaltySeconds

    const adjustments = [
      ...codeResult.penaltyItems.map((item) => ({
        ...item,
        display: secondsToTime(item.seconds),
      })),
      ...codeResult.bonusItems.map((item) => ({
        ...item,
        display: secondsToTime(item.seconds),
      })),
    ]
    const itemTimeAdjustments = (gameTeam.timeAddings || [])
      .filter((item) => ['item_time_rewind', 'item_time_freeze'].includes(item.source) && isTimeAddingForTask(item, taskIndex, task))
      .map((item) => { const seconds = Math.abs(getTimeAddingSeconds(item, gameTeam.endTime?.[taskIndex] || game.dateEndFact || new Date())); return { type: 'bonus', source: item.source, description: item.name, seconds, display: secondsToTime(seconds), includedInTaskTime: true } })
    adjustments.push(...itemTimeAdjustments)
    const itemRefunds = (gameTeam.timeAddings || []).filter((item) => ['item_penalty_shield', 'item_penalty_erase'].includes(item.source) && isTimeAddingForTask(item, taskIndex, task))
    adjustments.push(...itemRefunds.map((item) => ({ type: 'bonus', source: item.source, description: item.name, seconds: Math.abs(item.time), display: secondsToTime(Math.abs(item.time)) })))
    const itemStage = getClassicItemStage(gameTeam, task, taskIndex)
    const itemEffects = (gameTeam.classicProgress?.history || []).filter((event) => ['item_used', 'penalty_blocked'].includes(event.type) && event.stageId === String(task.stageKey || task._id || task.id || taskIndex)).map((event) => ({ key: event.key, title: event.itemTitle, description: event.description || event.itemTitle, type: event.effect?.type || 'penalty_shield', at: event.at }))

    if (wrongCodePenaltySeconds > 0) {
      adjustments.push({
        type: 'penalty',
        code: 'many_wrong_codes',
        description: 'Подбор кода',
        seconds: wrongCodePenaltySeconds,
        display: secondsToTime(wrongCodePenaltySeconds),
      })
    }

    if (taskFailurePenaltySeconds > 0) {
      adjustments.push({
        type: 'penalty',
        code: 'task_failure',
        description: 'Задание не выполнено',
        seconds: taskFailurePenaltySeconds,
        display: secondsToTime(taskFailurePenaltySeconds),
      })
    }

    return {
      taskIndex,
      taskTitle: typeof task?.title === 'string' ? task.title : '',
      taskDurationSeconds: taskDuration,
      variantId: task?.selectedVariantId || null,
      variantTitle: task?.variantTitle || '',
      isBonusTask,
      canceled: isCanceled,
      status,
      raw,
      seconds: numericDuration,
      normalizedSeconds,
      realSeconds: toDate(gameTeam.startTime?.[taskIndex]) && toDate(gameTeam.endTime?.[taskIndex]) ? getSecondsBetween(gameTeam.startTime[taskIndex], gameTeam.endTime[taskIndex]) : null,
      timeBonusSeconds: itemTimeAdjustments.reduce((sum, item) => sum + item.seconds, 0),
      itemBonusSeconds: itemRefunds.reduce((sum, item) => sum + Math.abs(item.time), 0),
      itemEffects,
      completionSource: itemStage?.completionSource || null,
      isFailedTask,
      virtualCodesCount: getVirtualMainCodesCount(gameTeam, task, taskIndex),
      penaltySeconds:
        taskFailurePenaltySeconds +
        codeResult.penaltySeconds +
        wrongCodePenaltySeconds,
      bonusSeconds: codeResult.bonusSeconds,
      manyWrongCodePenaltySeconds: wrongCodePenaltySeconds,
      adjustments,
      display: numericDuration === null ? raw : secondsToTime(numericDuration),
    }
  })

  const addings = Array.isArray(gameTeam?.timeAddings)
    ? gameTeam.timeAddings
        .filter((item) => shouldShowTimeAddingInAdjustments(item))
        .map((item) => {
          const taskIndex = Number(item?.taskIndex)
          const seconds = getTimeAddingSeconds(item, gameTeam.endTime?.[taskIndex] || game.dateEndFact || new Date())
          if (!Number.isFinite(seconds) || seconds === 0) {
            return null
          }
          return {
            type: seconds > 0 ? 'penalty' : 'bonus',
            seconds,
            absSeconds: Math.abs(seconds),
            display: secondsToTime(Math.abs(seconds)),
            name: typeof item?.name === 'string' ? item.name : '',
            taskId: item?.taskId || null,
            taskIndex: Number.isFinite(Number(item?.taskIndex))
              ? Number(item.taskIndex)
              : null,
            scope: normalizeTimeAddingScope(item),
            showInAdjustments: shouldShowTimeAddingInAdjustments(item),
            source: item.source || null,
          }
        })
        .filter(Boolean)
    : []

  const addingsSeconds = addings.reduce(
    (acc, item) =>
      item.scope === 'total_adjustment' ? acc + item.seconds : acc,
    0,
  )
  const finalSeconds =
    baseSeconds +
    failurePenaltySeconds +
    codePenaltySeconds +
    manyWrongCodePenaltySeconds -
    codeBonusSeconds +
    prequelResult.penaltyValue +
    prequelResult.wrongPenaltyValue -
    prequelResult.bonusValue +
    addingsSeconds

  const teamId =
    toStringId(team?._id ?? team?.id) || toStringId(gameTeam?.teamId) || ''

  return {
    teamId,
    teamName:
      typeof team?.name === 'string' && team.name.trim()
        ? team.name.trim()
        : 'Без названия',
    baseSeconds,
    baseDisplay: hasStopGame
      ? '[стоп игра]'
      : secondsToTime(baseSeconds) || '00:00:00',
    hasStopGame,
    failurePenaltySeconds,
    codePenaltySeconds,
    codeBonusSeconds,
    taskTimeBonusSeconds: taskResults.reduce((sum, task) => sum + task.timeBonusSeconds, 0),
    manyWrongCodePenaltySeconds,
    prequelBonusSeconds: prequelResult.bonusValue,
    prequelPenaltySeconds: prequelResult.penaltyValue,
    prequelWrongPenaltySeconds: prequelResult.wrongPenaltyValue,
    addingsSeconds,
    addings,
    finalSeconds,
    finalDisplay: secondsToTime(finalSeconds) || '00:00:00',
    taskResults,
    taskSequence,
    prequel: prequelResult,
    place: null,
  }
}

const buildPhotoTeamResult = (team, gameTeam, game) => {
  const tasks = Array.isArray(game?.tasks) ? game.tasks : []
  const taskFailurePenalty = Number(game?.taskFailurePenalty) || 0
  const addings = Array.isArray(gameTeam?.timeAddings)
    ? gameTeam.timeAddings
        .filter((item) => shouldShowTimeAddingInAdjustments(item))
        .map((item) => {
          const value = Number(item?.time)
          if (!Number.isFinite(value) || value === 0) {
            return null
          }

          // В фотоквесте +time трактуем как штраф (минус баллы), -time как бонус (плюс баллы)
          const points = value > 0 ? -value : Math.abs(value)
          return {
            type: value > 0 ? 'penalty' : 'bonus',
            points,
            absPoints: Math.abs(points),
            name: typeof item?.name === 'string' ? item.name : '',
            taskId: item?.taskId || null,
            taskIndex: Number.isFinite(Number(item?.taskIndex))
              ? Number(item.taskIndex)
              : null,
            scope: normalizeTimeAddingScope(item),
            showInAdjustments: shouldShowTimeAddingInAdjustments(item),
          }
        })
        .filter(Boolean)
    : []

  let taskPoints = 0
  let subTaskPoints = 0
  let failurePenaltyPoints = 0
  let codePenaltyPoints = 0
  let codeBonusPoints = 0
  let manyWrongCodePenaltyPoints = 0
  const prequelResult = getPrequelResult(game, gameTeam)

  const taskResults = tasks.map((task, taskIndex) => {
    const isCanceled = Boolean(task?.canceled)
    const isBonusTask = Boolean(task?.isBonusTask)
    const checks = getPhotoTaskChecks(gameTeam, taskIndex)
    const accepted = Boolean(checks?.accepted)

    const baseTaskPoints = accepted
      ? Number(task?.taskBonusForComplite) || 0
      : 0
    const taskSubTasks = Array.isArray(task?.subTasks) ? task.subTasks : []
    const acceptedSubTaskPoints = accepted
      ? taskSubTasks.reduce((acc, subTask) => {
          const subTaskId = toStringId(subTask?._id)
          if (!subTaskId || !checks[subTaskId]) {
            return acc
          }
          return acc + (Number(subTask?.bonus) || 0)
        }, 0)
      : 0

    const codeResult = getTaskPenaltyAndBonus(task, gameTeam, taskIndex)
    const wrongCodePenalty = getWrongCodePenalty(game, gameTeam, taskIndex)
    const taskFailurePoints =
      !isCanceled && !isBonusTask && !accepted ? taskFailurePenalty : 0

    taskPoints += baseTaskPoints
    subTaskPoints += acceptedSubTaskPoints
    failurePenaltyPoints += taskFailurePoints
    codePenaltyPoints += codeResult.penaltySeconds
    codeBonusPoints += codeResult.bonusSeconds
    manyWrongCodePenaltyPoints += wrongCodePenalty

    const resultPoints =
      baseTaskPoints +
      acceptedSubTaskPoints +
      (Number(codeResult.bonusSeconds) || 0) -
      (Number(codeResult.penaltySeconds) || 0) -
      wrongCodePenalty -
      taskFailurePoints

    return {
      taskIndex,
      taskTitle: typeof task?.title === 'string' ? task.title : '',
      variantId: task?.selectedVariantId || null,
      variantTitle: task?.variantTitle || '',
      accepted,
      canceled: isCanceled,
      taskPoints: baseTaskPoints,
      subTaskPoints: acceptedSubTaskPoints,
      failurePenaltyPoints: taskFailurePoints,
      codePenaltyPoints: Number(codeResult.penaltySeconds) || 0,
      codeBonusPoints: Number(codeResult.bonusSeconds) || 0,
      manyWrongCodePenaltyPoints: wrongCodePenalty,
      resultPoints,
      display: `${resultPoints} б.`,
    }
  })

  const addingsPoints = addings.reduce(
    (acc, item) =>
      item.scope === 'total_adjustment'
        ? acc + (Number(item.points) || 0)
        : acc,
    0,
  )
  const finalPoints =
    taskPoints +
    subTaskPoints +
    codeBonusPoints -
    codePenaltyPoints -
    manyWrongCodePenaltyPoints -
    failurePenaltyPoints +
    prequelResult.bonusValue -
    prequelResult.penaltyValue -
    prequelResult.wrongPenaltyValue +
    addingsPoints

  const teamId =
    toStringId(team?._id ?? team?.id) || toStringId(gameTeam?.teamId) || ''

  return {
    teamId,
    teamName:
      typeof team?.name === 'string' && team.name.trim()
        ? team.name.trim()
        : 'Без названия',
    scoringMode: 'points',
    taskPoints,
    subTaskPoints,
    failurePenaltyPoints,
    codePenaltyPoints,
    codeBonusPoints,
    manyWrongCodePenaltyPoints,
    prequelBonusPoints: prequelResult.bonusValue,
    prequelPenaltyPoints: prequelResult.penaltyValue,
    prequelWrongPenaltyPoints: prequelResult.wrongPenaltyValue,
    addingsPoints,
    addings,
    finalPoints,
    finalDisplay: `${finalPoints} б.`,
    taskResults,
    prequel: prequelResult,
    place: null,
  }
}

const buildTaskBoards = (teamsResults, game) => {
  const tasks = Array.isArray(game?.tasks) ? game.tasks : []

  return tasks.map((task, taskIndex) => {
    const entries = teamsResults
      .map((teamResult) => {
        const taskResult = teamResult.taskResults[taskIndex]
        if (!taskResult) {
          return null
        }
        return {
          teamId: teamResult.teamId,
          teamName: teamResult.teamName,
          status: taskResult.status,
          isFailedTask: Boolean(taskResult.isFailedTask),
          seconds: taskResult.seconds,
          display: taskResult.display,
          penaltySeconds: Number(taskResult.penaltySeconds) || 0,
          bonusSeconds: Number(taskResult.bonusSeconds) || 0,
          adjustments: Array.isArray(taskResult.adjustments)
            ? taskResult.adjustments
            : [],
        }
      })
      .filter(Boolean)
      .sort(compareTaskBoardEntries)

    const numericSeconds = entries
      .map((entry) => entry.seconds)
      .filter((seconds) => isNumeric(seconds))

    const averageSeconds =
      numericSeconds.length > 0
        ? Math.round(
            numericSeconds.reduce((acc, value) => acc + value, 0) /
              numericSeconds.length,
          )
        : null

    return {
      taskIndex,
      title: typeof task?.title === 'string' ? task.title : '',
      canceled: Boolean(task?.canceled),
      isBonusTask: Boolean(task?.isBonusTask),
      averageSeconds,
      averageDisplay: isNumeric(averageSeconds)
        ? secondsToTime(averageSeconds)
        : null,
      entries,
    }
  })
}

const buildHighlights = (taskBoards) => {
  const applicable = taskBoards.filter(
    (board) => !board.canceled && !board.isBonusTask,
  )

  const easiestTask = [...applicable]
    .filter((board) => isNumeric(board.averageSeconds))
    .sort((first, second) => first.averageSeconds - second.averageSeconds)[0]

  const hardestTask = [...applicable]
    .filter((board) => isNumeric(board.averageSeconds))
    .sort((first, second) => second.averageSeconds - first.averageSeconds)[0]

  let fastestCompletion = null
  applicable.forEach((board) => {
    board.entries.forEach((entry) => {
      if (!isNumeric(entry.seconds)) {
        return
      }

      if (!fastestCompletion || entry.seconds < fastestCompletion.seconds) {
        fastestCompletion = {
          taskIndex: board.taskIndex,
          taskTitle: board.title,
          teamId: entry.teamId,
          teamName: entry.teamName,
          seconds: entry.seconds,
          display: secondsToTime(entry.seconds),
        }
      }
    })
  })

  return {
    easiestTask: easiestTask
      ? {
          taskIndex: easiestTask.taskIndex,
          taskTitle: easiestTask.title,
          averageSeconds: easiestTask.averageSeconds,
          averageDisplay: easiestTask.averageDisplay,
        }
      : null,
    hardestTask: hardestTask
      ? {
          taskIndex: hardestTask.taskIndex,
          taskTitle: hardestTask.title,
          averageSeconds: hardestTask.averageSeconds,
          averageDisplay: hardestTask.averageDisplay,
        }
      : null,
    fastestCompletion,
  }
}

const resolveGameDuration = ({ game, gameTeams }) => {
  const factStart = toDate(game?.dateStartFact)
  const factEnd = toDate(game?.dateEndFact)

  let startedAt = factStart
  let endedAt = factEnd

  if (!startedAt || !endedAt) {
    const allStarts = []
    const allEnds = []

    gameTeams.forEach((gameTeam) => {
      const starts = Array.isArray(gameTeam?.startTime)
        ? gameTeam.startTime
        : []
      const ends = Array.isArray(gameTeam?.endTime) ? gameTeam.endTime : []

      starts.forEach((value) => {
        const date = toDate(value)
        if (date) {
          allStarts.push(date)
        }
      })

      ends.forEach((value) => {
        const date = toDate(value)
        if (date) {
          allEnds.push(date)
        }
      })
    })

    if (!startedAt && allStarts.length > 0) {
      startedAt = new Date(Math.min(...allStarts.map((item) => item.getTime())))
    }

    if (!endedAt) {
      const endCandidates = allEnds.length > 0 ? allEnds : allStarts
      if (endCandidates.length > 0) {
        endedAt = new Date(
          Math.max(...endCandidates.map((item) => item.getTime())),
        )
      }
    }
  }

  if (!startedAt || !endedAt) {
    return {
      gameDurationSeconds: null,
      gameDurationDisplay: null,
      gameStartedAt: startedAt ? startedAt.toISOString() : null,
      gameEndedAt: endedAt ? endedAt.toISOString() : null,
    }
  }

  const gameDurationSeconds = getSecondsBetween(startedAt, endedAt)

  return {
    gameDurationSeconds,
    gameDurationDisplay: secondsToTime(gameDurationSeconds),
    gameStartedAt: startedAt.toISOString(),
    gameEndedAt: endedAt.toISOString(),
  }
}

const buildStoryTeamResult = ({ team, gameTeam, game }) => {
  const teamId = toStringId(team?._id ?? team?.id)
  const progress =
    gameTeam?.storyProgress && typeof gameTeam.storyProgress === 'object'
      ? gameTeam.storyProgress
      : {}
  const startedAt = toDate(progress?.startedAt)
  const finishedAt =
    toDate(progress?.finishedAt) ||
    (progress?.status === 'in_progress' ? toDate(game?.dateEndFact) : null)
  const durationSeconds =
    startedAt && finishedAt
      ? Math.max(0, Math.round((finishedAt.getTime() - startedAt.getTime()) / 1000))
      : null
  const endingId = toStringId(progress?.currentEndingId)
  const ending = (Array.isArray(game?.storyEndings) ? game.storyEndings : []).find(
    (item) => toStringId(item?.id) === endingId,
  )
  const inventory = Array.isArray(progress?.inventory) ? progress.inventory : []
  const investigationMode =
    game?.storyConfig?.experienceMode === 'investigation'
  const evidenceById = new Map(
    (Array.isArray(game?.storyEvidence) ? game.storyEvidence : []).map((item) => [
      toStringId(item?.id),
      item,
    ]),
  )
  const accusation = progress?.accusation || {}
  const accusedCharacter = (Array.isArray(game?.storyCharacters)
    ? game.storyCharacters
    : []
  ).find((item) => toStringId(item?.id) === toStringId(accusation?.culpritId))
  const selectedMotive = (Array.isArray(game?.storyAccusation?.motives)
    ? game.storyAccusation.motives
    : []
  ).find((item) => toStringId(item?.id) === toStringId(accusation?.motiveId))
  const selectedEvidenceIds = Array.isArray(accusation?.evidenceIds)
    ? accusation.evidenceIds.map(toStringId).filter(Boolean)
    : []

  return {
    teamId,
    teamName:
      typeof team?.name === 'string' && team.name.trim()
        ? team.name.trim()
        : 'Без названия',
    place: null,
    status: progress?.status || 'not_started',
    score: Number(progress?.score) || 0,
    startedAt: startedAt ? startedAt.toISOString() : null,
    finishedAt: finishedAt ? finishedAt.toISOString() : null,
    durationSeconds,
    durationDisplay: durationSeconds === null ? null : secondsToTime(durationSeconds),
    completedNodesCount: Array.isArray(progress?.completedNodeIds)
      ? progress.completedNodeIds.length
      : 0,
    usedCluesCount: Array.isArray(progress?.usedClueIds)
      ? progress.usedClueIds.length
      : 0,
    activeItemsCount: inventory.filter((item) => item?.status === 'active').length,
    consumedItemsCount: inventory.filter((item) => item?.status === 'consumed').length,
    ending: ending
      ? {
          id: toStringId(ending?.id),
          title: typeof ending?.title === 'string' ? ending.title : '',
          type: typeof ending?.type === 'string' ? ending.type : 'neutral',
          descriptionRich:
            typeof ending?.descriptionRich === 'string'
              ? ending.descriptionRich
              : '',
          media: Array.isArray(ending?.media) ? ending.media : [],
        }
      : null,
    investigation: investigationMode
      ? {
          currentNodeId: toStringId(progress?.currentNodeId) || null,
          elapsedMinutes: Math.max(0, Number(progress?.elapsedMinutes) || 0),
          deadlineMinutes:
            game?.storyConfig?.investigation?.deadlineMinutes ?? null,
          accusation: accusation?.submittedAt
            ? {
                submittedAt: toDate(accusation.submittedAt)?.toISOString() || null,
                submittedAtMinute: accusation?.submittedAtMinute ?? null,
                culpritId: toStringId(accusation?.culpritId) || null,
                culpritTitle:
                  typeof accusedCharacter?.title === 'string'
                    ? accusedCharacter.title
                    : '',
                motiveId: toStringId(accusation?.motiveId) || null,
                motiveTitle:
                  typeof selectedMotive?.title === 'string'
                    ? selectedMotive.title
                    : '',
                evidenceIds: selectedEvidenceIds,
                outcomeId: toStringId(accusation?.outcomeId) || null,
              }
            : null,
          selectedEvidence:
            game?.storyConfig?.investigation?.showEvidenceToTeam === false
              ? []
              : selectedEvidenceIds
                  .map((id) => evidenceById.get(id))
                  .filter(Boolean)
                  .map((item) => ({
                    id: toStringId(item?.id),
                    title: typeof item?.title === 'string' ? item.title : '',
                    descriptionRich:
                      typeof item?.descriptionRich === 'string'
                        ? item.descriptionRich
                        : '',
                  })),
          discoveredEvidenceCount: Array.isArray(
            progress?.discoveredEvidenceIds,
          )
            ? progress.discoveredEvidenceIds.length
            : 0,
          usedInteractionCount: Array.isArray(progress?.usedInteractionIds)
            ? progress.usedInteractionIds.length
            : 0,
          journalEntryCount: Array.isArray(progress?.journal)
            ? progress.journal.length
            : 0,
          solution: game?.storyConfig?.investigation?.revealSolutionAfterFinish
            ? {
                culpritId:
                  toStringId(game?.storyAccusation?.correctCulpritId) || null,
                motiveId:
                  toStringId(game?.storyAccusation?.correctMotiveId) || null,
              }
            : null,
        }
      : null,
    prequel: getPrequelResult(game, gameTeam),
  }
}

const buildStoryGameResult = ({
  game,
  teams,
  gameTeams,
  teamsUsers,
  outOfCompetitionTeamIds,
}) => {
  const teamResults = teams.map((team) => {
    const teamId = toStringId(team?._id ?? team?.id)
    const gameTeam = gameTeams.find(
      (item) => toStringId(item?.teamId) === teamId,
    )
    return {
      ...buildStoryTeamResult({ team, gameTeam, game }),
      outOfCompetition: Boolean(teamId && outOfCompetitionTeamIds.has(teamId)),
    }
  })
  const sortedTeams = teamResults
    .filter((item) => !item.outOfCompetition)
    .sort((first, second) => first.teamName.localeCompare(second.teamName, 'ru'))
  const outOfCompetitionTeams = teamResults
    .filter((item) => item.outOfCompetition)
    .sort((first, second) => first.teamName.localeCompare(second.teamName, 'ru'))
  const duration = resolveGameDuration({ game, gameTeams })

  return {
    snapshots: { teams, gameTeams, teamsUsers },
    teamsPlaces: {},
    computed: {
      version: 1,
      generatedAt: new Date().toISOString(),
      summary: {
        scoringMode: 'story',
        experienceMode:
          game?.storyConfig?.experienceMode === 'investigation'
            ? 'investigation'
            : 'quest',
        teamsCount: sortedTeams.length,
        participantsCount: teamsUsers.length,
        outOfCompetitionTeamsCount: outOfCompetitionTeams.length,
        nodesCount: Array.isArray(game?.storyNodes) ? game.storyNodes.length : 0,
        gameDurationSeconds: duration.gameDurationSeconds,
        gameDurationDisplay: duration.gameDurationDisplay,
        gameStartedAt: duration.gameStartedAt,
        gameEndedAt: duration.gameEndedAt,
      },
      teams: sortedTeams,
      outOfCompetitionTeams,
      taskBoards: [],
      highlights: null,
    },
  }
}

const getResultSnapshots = (game) => {
  const currentResult =
    game?.result && typeof game.result === 'object' ? game.result : {}
  const hasTeams =
    Array.isArray(currentResult?.teams) && currentResult.teams.length > 0
  const hasGameTeams =
    Array.isArray(currentResult?.gameTeams) &&
    currentResult.gameTeams.length > 0
  const hasTeamsUsers =
    Array.isArray(currentResult?.teamsUsers) &&
    currentResult.teamsUsers.length > 0

  if (hasTeams && hasGameTeams && hasTeamsUsers) {
    return {
      teams: currentResult.teams,
      gameTeams: currentResult.gameTeams,
      teamsUsers: currentResult.teamsUsers,
    }
  }

  const error = new Error(
    'Снапшоты результатов отсутствуют. Сначала сохраните result.teams/result.gameTeams/result.teamsUsers при остановке игры.',
  )
  error.code = 'RESULT_SNAPSHOTS_MISSING'
  throw error
}

const buildGameResultComputed = async ({ game }) => {
  const snapshots = getResultSnapshots(game)
  const teams = Array.isArray(snapshots.teams) ? snapshots.teams : []
  const gameTeams = Array.isArray(snapshots.gameTeams)
    ? snapshots.gameTeams
    : []
  const teamsUsers = Array.isArray(snapshots.teamsUsers)
    ? snapshots.teamsUsers
    : []
  const outOfCompetitionTeamIds = new Set(
    gameTeams
      .filter((item) => Boolean(item?.outOfCompetition))
      .map((item) => toStringId(item?.teamId))
      .filter(Boolean),
  )

  if (game?.type === 'story') {
    return buildStoryGameResult({
      game,
      teams,
      gameTeams,
      teamsUsers,
      outOfCompetitionTeamIds,
    })
  }

  const isPhotoGame = game?.type === 'photo'
  const teamsResults = teams.map((team) => {
    const teamId = toStringId(team?._id ?? team?.id)
    const gameTeam = gameTeams.find(
      (item) => toStringId(item?.teamId) === teamId,
    )
    const baseResult = isPhotoGame
      ? buildPhotoTeamResult(team, gameTeam, game)
      : buildTeamResult(team, gameTeam, game)
    return {
      ...baseResult,
      outOfCompetition: Boolean(teamId && outOfCompetitionTeamIds.has(teamId)),
    }
  })

  const rankedTeams = teamsResults.filter((item) => !item?.outOfCompetition)
  const outOfCompetitionTeams = teamsResults.filter((item) =>
    Boolean(item?.outOfCompetition),
  )

  const sortedTeams = [...rankedTeams].sort((first, second) => {
    if (isPhotoGame) {
      const a = Number(first?.finalPoints)
      const b = Number(second?.finalPoints)
      if (Number.isFinite(a) && Number.isFinite(b) && a !== b) {
        return b - a
      }
    } else if (first.finalSeconds !== second.finalSeconds) {
      return first.finalSeconds - second.finalSeconds
    }

    return first.teamName.localeCompare(second.teamName, 'ru')
  })

  const teamsPlaces = {}
  sortedTeams.forEach((teamResult, index) => {
    const place = index + 1
    teamResult.place = place
    if (teamResult.teamId) {
      teamsPlaces[teamResult.teamId] = place
    }
  })

  outOfCompetitionTeams.forEach((teamResult) => {
    teamResult.place = null
  })

  const taskBoards = buildTaskBoards(sortedTeams, game)
  const highlights = buildHighlights(taskBoards)
  const duration = resolveGameDuration({ game, gameTeams })
  const rankedTeamIds = new Set(Object.keys(teamsPlaces))
  const rankedParticipantsCount = teamsUsers.filter((membership) =>
    rankedTeamIds.has(toStringId(membership?.teamId) || ''),
  ).length

  return {
    snapshots: {
      teams,
      gameTeams,
      teamsUsers,
    },
    teamsPlaces,
    computed: {
      version: 1,
      generatedAt: new Date().toISOString(),
      summary: {
        scoringMode: isPhotoGame ? 'points' : 'time',
        teamsCount: sortedTeams.length,
        participantsCount: rankedParticipantsCount,
        outOfCompetitionTeamsCount: outOfCompetitionTeams.length,
        tasksCount: Array.isArray(game?.tasks) ? game.tasks.length : 0,
        gameDurationSeconds: duration.gameDurationSeconds,
        gameDurationDisplay: duration.gameDurationDisplay,
        gameStartedAt: duration.gameStartedAt,
        gameEndedAt: duration.gameEndedAt,
      },
      teams: sortedTeams,
      outOfCompetitionTeams,
      taskBoards,
      highlights,
    },
  }
}

export default buildGameResultComputed
import { resolveClassicGame } from '../helpers/classicVariants.js'
