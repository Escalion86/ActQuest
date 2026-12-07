import { compareGameControlTeams } from '@helpers/gameControlProgress'
import { acquireGameProcessLock, releaseGameProcessLock, guardGameProgressModel, refreshProgressGame } from '@server/gameProcessLock'
import normalizeTelegramId from '@helpers/normalizeTelegramId'
import { normalizeTaskTheme } from '@helpers/taskThemes'
import buildGameTaskOverview from '@helpers/buildGameTaskOverview'
import { isTechnicalTask, resolveRequiredMainCodesCount } from '@helpers/classicGameRules'
import { getTaskTimeAdjustmentSeconds, isTimeAddingForTask as matchesTaskTimeAdding } from '@helpers/taskTimeAdjustments'
import { getTimeAddingSeconds, getActiveTaskFreeze } from '@helpers/taskTimeAdjustments'
import { getVirtualMainCodesCount, getClassicFoundMainCodesCount, getClassicItemStage } from '@helpers/classicItemProgress'
import { getTaskDurationSeconds, getClueTimesSeconds, getTimedCluesCountForTask, hasCustomTaskTiming } from '@helpers/taskTiming'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'

import { authOptions } from '@server/auth/authOptions'
import { toStringId } from '@helpers/idAndDate'
import getSecondsBetween from '@helpers/getSecondsBetween'
import {
  getGamePrequels,
  getGameTeamPrequelProgresses,
} from '@helpers/normalizePrequel'
import dbConnectGlobal from '@utils/dbConnectGlobal'
import { fetchUnreadTeamMessageCounts } from '@server/gameTeamMessages'
import { notifyAgentsForGameTeamProgress } from '@server/agentNotifications'
import { canAccessGameAsModerator } from '@helpers/gameAssignmentAccess'
import { canManageGame } from '@server/gameHistory/gameManageAccess'
import { gameTeamTaskProgressFields, getStartedGameTaskIds } from '@server/startedGameTasks'
import {
  getTaskIndexForStep,
  getTeamTaskSequence,
  normalizeTaskDistributionMode,
} from '@helpers/taskDistribution'

const normalizeStringId = (value) => {
  if (value === null || value === undefined) {
    return ''
  }

  if (typeof value === 'string') {
    return value.trim()
  }

  if (typeof value?.toString === 'function') {
    const nextValue = value.toString()
    return nextValue === '[object Object]' ? '' : nextValue.trim()
  }

  return ''
}

const normalizeText = (value) =>
  typeof value === 'string'
    ? value.trim()
    : Number.isFinite(value)
      ? String(value).trim()
      : ''

const normalizeCodeEntry = (value) => {
  if (typeof value === 'string') {
    const code = value.trim()
    return code ? { code, image: '', description: '' } : null
  }

  if (!value || typeof value !== 'object') {
    return null
  }

  const code =
    normalizeText(value.code) ||
    normalizeText(value.value) ||
    normalizeText(value.text)
  if (!code) {
    return null
  }

  return {
    code,
    image: normalizeText(value.image),
    description: normalizeText(value.description),
  }
}

const normalizeTaskPreview = (task, index, taskTheme) => {
  const clues = Array.isArray(task?.clues)
    ? task.clues.map((clue) => ({
        clue: normalizeText(clue?.clue),
        clueRich: normalizeText(clue?.clueRich),
      }))
    : []

  const mainCodes = !isTechnicalTask(task) && Array.isArray(task?.codes)
    ? task.codes
        .map((item) => normalizeText(item))
        .filter(Boolean)
    : []

  const codePhotos = Array.isArray(task?.codePhotos)
    ? task.codePhotos.map((item) => normalizeText(item)).slice(0, mainCodes.length)
    : []

  const bonusCodes = Array.isArray(task?.bonusCodes)
    ? task.bonusCodes.map(normalizeCodeEntry).filter(Boolean)
    : []

  const penaltyCodes = Array.isArray(task?.penaltyCodes)
    ? task.penaltyCodes.map(normalizeCodeEntry).filter(Boolean)
    : []

  return {
    id: normalizeText(task?.id) || `task-${index + 1}`,
    type: task?.type,
    isBonusTask: Boolean(task?.isBonusTask),
    title: normalizeText(task?.title),
    publicTitle: normalizeText(task?.publicTitle),
    task: normalizeText(task?.task),
    taskTheme: normalizeTaskTheme(taskTheme),
    taskRich: normalizeText(task?.taskRich),
    howToSolve: normalizeText(task?.howToSolve),
    numCodesToCompliteTask:
      task?.numCodesToCompliteTask ?? task?.numCodesToCompleteTask ?? null,
    coordinates: task?.coordinates || null,
    clues,
    codes: mainCodes,
    codePhotos,
    bonusCodes,
    penaltyCodes,
  }
}

const normalizeCode = (value) => {
  if (typeof value === 'string') {
    return value.trim().toLowerCase()
  }

  if (Number.isFinite(value)) {
    return String(value).trim().toLowerCase()
  }

  if (!value || typeof value !== 'object') {
    return ''
  }

  const fromCode =
    (typeof value.code === 'string' && value.code.trim()) ||
    (Number.isFinite(value.code) ? String(value.code).trim() : '')
  if (fromCode) {
    return fromCode.toLowerCase()
  }

  const fromValue =
    (typeof value.value === 'string' && value.value.trim()) ||
    (Number.isFinite(value.value) ? String(value.value).trim() : '')
  if (fromValue) {
    return fromValue.toLowerCase()
  }

  const fromText =
    (typeof value.text === 'string' && value.text.trim()) ||
    (Number.isFinite(value.text) ? String(value.text).trim() : '')
  if (fromText) {
    return fromText.toLowerCase()
  }

  return ''
}

const normalizeIsoDate = (value) => {
  if (!value) return null
  const parsed = value instanceof Date ? value : new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

const normalizeCodeAttemptEntry = (entry) => {
  if (!entry || typeof entry !== 'object') {
    return null
  }

  const taskIndex = Number(entry.taskIndex)
  if (!Number.isInteger(taskIndex) || taskIndex < 0) {
    return null
  }

  const code = normalizeCode(entry.code)
  if (!code) {
    return null
  }

  const category = normalizeText(entry.category)
  const normalizedCategory =
    category === 'main' ||
    category === 'bonus' ||
    category === 'penalty' ||
    category === 'wrong'
      ? category
      : 'wrong'

  const status = normalizeText(entry.status)
  const normalizedStatus =
    status === 'accepted' || status === 'rejected' ? status : 'rejected'

  const source = normalizeText(entry.source)
  const normalizedSource = source === 'telegram' ? 'telegram' : 'web'

  return {
    taskIndex,
    code,
    category: normalizedCategory,
    status: normalizedStatus,
    source: normalizedSource,
    scope: entry.scope === 'game' ? 'game' : null,
    createdAt: normalizeIsoDate(entry.createdAt),
  }
}

const normalizeTaskFailureEntry = (entry) => {
  if (!entry || typeof entry !== 'object') {
    return null
  }

  const taskIndex = Number(entry.taskIndex)
  const failedAt = normalizeIsoDate(entry.failedAt)
  if (!Number.isInteger(taskIndex) || taskIndex < 0 || !failedAt) {
    return null
  }

  const source = normalizeText(entry.source)
  const normalizedSource =
    source === 'admin' || source === 'system' || source === 'timeout'
      ? source
      : 'captain'

  return {
    taskIndex,
    taskId: normalizeText(entry.taskId),
    failedAt,
    source: normalizedSource,
    reason: normalizeText(entry.reason),
  }
}

const getTaskIdValue = (task) =>
  task?._id !== null && task?._id !== undefined ? String(task._id) : ''

const isCaptainForceClueAdding = (adding) => {
  const source = normalizeText(adding?.source)
  const name = normalizeText(adding?.name)
  return source === 'captain_force_clue' ||
    (source !== 'game_code' && name.startsWith('Досрочная подсказка'))
}

const hasTimeAddingTaskBinding = (adding) => {
  const hasTaskId =
    typeof adding?.taskId === 'string' && adding.taskId.trim() !== ''
  const hasTaskIndex = Number.isInteger(Number(adding?.taskIndex))
  return hasTaskId || hasTaskIndex
}

const normalizeTimeAddingScope = (adding) => {
  const scope = normalizeText(adding?.scope)
  if (isCaptainForceClueAdding(adding) && hasTimeAddingTaskBinding(adding)) {
    return 'task_elapsed'
  }
  if (scope === 'task_elapsed') return 'task_elapsed'
  if (scope === 'total_adjustment') return 'total_adjustment'
  return 'total_adjustment'
}

const shouldShowTimeAddingInAdjustments = (adding) => {
  const scope = normalizeTimeAddingScope(adding)
  if (isCaptainForceClueAdding(adding)) return false
  if (scope === 'total_adjustment') return true
  if (typeof adding?.showInAdjustments === 'boolean') {
    return adding.showInAdjustments
  }
  return !isCaptainForceClueAdding(adding)
}

const isTimeAddingForTask = (adding, taskIndex, task) => {
  return matchesTaskTimeAdding(adding, taskIndex, task)
}

const getTaskElapsedAdjustmentSeconds = ({ timeAddings, taskIndex, task }) => {
  const addings = Array.isArray(timeAddings) ? timeAddings : []
  return addings.reduce((sum, adding) => {
    if (normalizeTimeAddingScope(adding) !== 'task_elapsed') return sum
    if (!isTimeAddingForTask(adding, taskIndex, task)) return sum
    const seconds = getTimeAddingSeconds(adding)
    return Number.isFinite(seconds) ? sum + Math.round(seconds) : sum
  }, 0)
}

const getClueAdvanceSecondsForTask = ({ timeAddings, taskIndex, task }) => {
  return getTaskTimeAdjustmentSeconds({ timeAddings, taskIndex, task })
}

const getForcedClueAddingsCountForTask = ({ timeAddings, taskIndex, task }) => {
  const addings = Array.isArray(timeAddings) ? timeAddings : []

  return addings.filter((adding) => {
    if (!isCaptainForceClueAdding(adding)) return false
    return isTimeAddingForTask(adding, taskIndex, task)
  }).length
}

const toDateValue = (value) => {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

const cloneDateValue = (value) => {
  const date = toDateValue(value)
  return date ? new Date(date.getTime()) : null
}

const ensureArrayLength = (value, length, fallback = null) => {
  const source = Array.isArray(value) ? value : []
  return Array.from({ length }, (_, index) =>
    index < source.length ? source[index] : fallback,
  )
}

const normalizeTaskFailuresForUpdate = (value) =>
  Array.isArray(value)
    ? value
        .map((item) => {
          const taskIndex = Number(item?.taskIndex)
          const failedAt = toDateValue(item?.failedAt)
          if (!Number.isInteger(taskIndex) || taskIndex < 0 || !failedAt) {
            return null
          }

          const source = normalizeText(item?.source)
          const normalizedSource =
            source === 'admin' || source === 'system' || source === 'timeout'
              ? source
              : 'captain'

          return {
            taskIndex,
            taskId: normalizeText(item?.taskId),
            failedAt,
            source: normalizedSource,
            reason: normalizeText(item?.reason),
          }
        })
        .filter(Boolean)
    : []

const getTaskFailureForIndex = (gameTeam, taskIndex) =>
  normalizeTaskFailuresForUpdate(gameTeam?.taskFailures).find(
    (item) => item.taskIndex === taskIndex,
  ) || null

const syncGameTeamProgressForStatus = async (options) => {
  const { gamesTeamsModel, gameTeam } = options
  const lock = await acquireGameProcessLock({ GamesTeams: gamesTeamsModel, teamId: gameTeam._id })
  if (!lock.acquired) return gameTeam
  try {
    return await syncGameTeamProgressForStatusUnlocked({
      ...options,
      game: await refreshProgressGame(gamesTeamsModel, options.game),
      gameTeam: lock.gameTeam,
      gamesTeamsModel: guardGameProgressModel(gamesTeamsModel, lock),
    })
  } finally {
    await releaseGameProcessLock({ GamesTeams: gamesTeamsModel, teamId: gameTeam._id, token: lock.token })
  }
}

const syncGameTeamProgressForStatusUnlocked = async ({
  game,
  gameTeam,
  gamesTeamsModel,
  now = new Date(),
}) => {
  if (game?.status !== 'started') return gameTeam
  const tasks = Array.isArray(game?.tasks) ? game.tasks : []
  const tasksCount = tasks.length
  if (!gameTeam || tasksCount === 0) return gameTeam

  const breakDuration = Math.max(0, Number(game?.breakDuration) || 0)
  const nowDate = toDateValue(now) || new Date()
  const nowMs = nowDate.getTime()

  const getEffectiveElapsedSeconds = (teamState, taskIndex, startAt) => {
    const startDate = toDateValue(startAt)
    if (!startDate) return 0

    const realElapsed = Math.max(
      Math.floor((nowMs - startDate.getTime()) / 1000),
      0,
    )

    return (
      realElapsed +
      getClueAdvanceSecondsForTask({
        timeAddings: teamState?.timeAddings,
        taskIndex,
        task: tasks[taskIndex],
      })
    )
  }

  const getTimeoutFailedAt = (teamState, taskIndex, startAt) => {
    const taskDuration = getTaskDurationSeconds(game, tasks[taskIndex])
    const startDate = toDateValue(startAt)
    if (!startDate) return null

    const clueAdvance = getClueAdvanceSecondsForTask({
      timeAddings: teamState?.timeAddings,
      taskIndex,
      task: tasks[taskIndex],
    })

    return new Date(
      startDate.getTime() + Math.max(taskDuration - clueAdvance, 0) * 1000,
    )
  }

  const buildTimeoutFailureUpdates = (teamState, taskIndex, failedAt) => {
    const existingFailures = normalizeTaskFailuresForUpdate(
      teamState?.taskFailures,
    )
    const hasExistingFailure = existingFailures.some(
      (item) => item.taskIndex === taskIndex,
    )

    if (hasExistingFailure || !failedAt) {
      return {}
    }

    return {
      taskFailures: [
        ...existingFailures,
        {
          taskIndex,
          taskId: getTaskIdValue(tasks[taskIndex]),
          failedAt,
          source: 'timeout',
          reason: 'task_timeout',
        },
      ],
    }
  }

  const updateTeam = async (teamState, updates) => {
    if (!updates || Object.keys(updates).length === 0) {
      return teamState
    }

    const updatedTeam = await gamesTeamsModel
      .findByIdAndUpdate(teamState._id, updates, { returnDocument: 'after' })
      .lean()

    return updatedTeam ?? { ...teamState, ...updates }
  }

  const advanceToNextTask = async (
    teamState,
    nextStep,
    nextTaskIndex,
    startedAt,
    extraUpdates = {},
  ) => {
    const startTimeUpdates = ensureArrayLength(
      teamState.startTime,
      tasksCount,
      null,
    ).map(cloneDateValue)
    startTimeUpdates[nextTaskIndex] = toDateValue(startedAt) || nowDate

    const forcedCluesUpdates = ensureArrayLength(
      teamState.forcedClues,
      tasksCount,
      0,
    ).map((value) => {
      const numeric = Number(value)
      return Number.isFinite(numeric) ? numeric : 0
    })
    forcedCluesUpdates[nextTaskIndex] = 0

    return updateTeam(teamState, {
      ...extraUpdates,
      activeNum: nextStep,
      startTime: startTimeUpdates,
      forcedClues: forcedCluesUpdates,
    })
  }

  const progressOnce = async (teamState) => {
    const activeStep = Number.isInteger(teamState?.activeNum)
      ? teamState.activeNum
      : 0
    const taskIndex = getTaskIndexForStep(game, teamState, activeStep)
    const taskDuration = getTaskDurationSeconds(game, tasks[taskIndex])
    if (activeStep >= tasksCount || taskIndex === null) return teamState

    const nextStep = activeStep + 1
    const nextIndex = getTaskIndexForStep(game, teamState, nextStep)
    const hasNextTask = nextIndex !== null
    const startTimes = ensureArrayLength(teamState.startTime, tasksCount, null)
    const endTimes = ensureArrayLength(teamState.endTime, tasksCount, null)
    const activeStart = toDateValue(startTimes[taskIndex])
    const activeEnd = toDateValue(endTimes[taskIndex])
    const activeFailure = getTaskFailureForIndex(teamState, taskIndex)

    if (!hasNextTask) {
      if (activeEnd) {
        return updateTeam(teamState, { activeNum: nextStep })
      }

      if (activeStart && taskDuration > 0) {
        const elapsed = getEffectiveElapsedSeconds(
          teamState,
          taskIndex,
          activeStart,
        )
        if (elapsed >= taskDuration) {
          const failedAt = getTimeoutFailedAt(teamState, taskIndex, activeStart)
          return updateTeam(teamState, {
            ...buildTimeoutFailureUpdates(teamState, taskIndex, failedAt),
            activeNum: nextStep,
          })
        }
      }

      return teamState
    }

    if (activeFailure?.failedAt) {
      const failedAt = toDateValue(activeFailure.failedAt)
      if (!failedAt) return teamState
      if (breakDuration <= 0) {
        return advanceToNextTask(teamState, nextStep, nextIndex, failedAt)
      }

      const elapsedAfterFailure = Math.max(
        Math.floor((nowMs - failedAt.getTime()) / 1000),
        0,
      )
      if (elapsedAfterFailure >= breakDuration) {
        return advanceToNextTask(
          teamState,
          nextStep,
          nextIndex,
          new Date(failedAt.getTime() + breakDuration * 1000),
        )
      }

      return teamState
    }

    if (activeEnd) {
      if (breakDuration <= 0) {
        return advanceToNextTask(teamState, nextStep, nextIndex, activeEnd)
      }

      const elapsedAfterEnd = Math.max(
        Math.floor((nowMs - activeEnd.getTime()) / 1000),
        0,
      )
      if (elapsedAfterEnd >= breakDuration) {
        return advanceToNextTask(
          teamState,
          nextStep,
          nextIndex,
          new Date(activeEnd.getTime() + breakDuration * 1000),
        )
      }

      return teamState
    }

    if (activeStart && taskDuration > 0) {
      const elapsed = getEffectiveElapsedSeconds(teamState, taskIndex, activeStart)
      if (elapsed >= taskDuration) {
        const failedAt = getTimeoutFailedAt(teamState, taskIndex, activeStart)
        const timeoutUpdates = buildTimeoutFailureUpdates(
          teamState,
          taskIndex,
          failedAt,
        )

        if (breakDuration > 0) {
          if (elapsed >= taskDuration + breakDuration) {
            return advanceToNextTask(
              teamState,
              nextStep,
              nextIndex,
              new Date(failedAt.getTime() + breakDuration * 1000),
              timeoutUpdates,
            )
          }

          return updateTeam(teamState, timeoutUpdates)
        }

        return advanceToNextTask(
          teamState,
          nextStep,
          nextIndex,
          failedAt,
          timeoutUpdates,
        )
      }
    }

    return teamState
  }

  let effectiveTeam = gameTeam
  for (let guard = 0; guard < tasksCount + 1; guard += 1) {
    const beforeSignature = JSON.stringify({
      activeNum: Number.isInteger(effectiveTeam?.activeNum)
        ? effectiveTeam.activeNum
        : 0,
      startTime: ensureArrayLength(effectiveTeam?.startTime, tasksCount, null).map(
        (value) => toDateValue(value)?.toISOString() || null,
      ),
      taskFailures: normalizeTaskFailuresForUpdate(
        effectiveTeam?.taskFailures,
      ).map((item) => ({
        taskIndex: item.taskIndex,
        failedAt: item.failedAt.toISOString(),
        source: item.source,
      })),
    })

    const nextTeam = await progressOnce(effectiveTeam)
    effectiveTeam = nextTeam || effectiveTeam

    const afterSignature = JSON.stringify({
      activeNum: Number.isInteger(effectiveTeam?.activeNum)
        ? effectiveTeam.activeNum
        : 0,
      startTime: ensureArrayLength(effectiveTeam?.startTime, tasksCount, null).map(
        (value) => toDateValue(value)?.toISOString() || null,
      ),
      taskFailures: normalizeTaskFailuresForUpdate(
        effectiveTeam?.taskFailures,
      ).map((item) => ({
        taskIndex: item.taskIndex,
        failedAt: item.failedAt.toISOString(),
        source: item.source,
      })),
    })

    if (afterSignature === beforeSignature) {
      break
    }
  }

  return effectiveTeam
}

const sortAttemptsByTime = (a, b) => {
  const aDate = a?.createdAt ? Date.parse(a.createdAt) : Number.NaN
  const bDate = b?.createdAt ? Date.parse(b.createdAt) : Number.NaN
  const aHasDate = Number.isFinite(aDate)
  const bHasDate = Number.isFinite(bDate)

  if (aHasDate && bHasDate) {
    return aDate - bDate
  }
  if (aHasDate && !bHasDate) {
    return -1
  }
  if (!aHasDate && bHasDate) {
    return 1
  }
  return 0
}

const normalizeCodesArray = (value) =>
  (Array.isArray(value) ? value : [])
    .map((item) => normalizeCode(item))
    .filter(Boolean)

const resolveCodeDisplay = (value) => {
  if (typeof value === 'string') {
    return value.trim()
  }

  if (Number.isFinite(value)) {
    return String(value).trim()
  }

  if (!value || typeof value !== 'object') {
    return ''
  }

  const fromCode = normalizeText(value.code)
  if (fromCode) {
    return fromCode
  }

  const fromValue = normalizeText(value.value)
  if (fromValue) {
    return fromValue
  }

  const fromText = normalizeText(value.text)
  if (fromText) {
    return fromText
  }

  return ''
}

const buildCodeDescriptionLookup = (definitions) => {
  const lookup = new Map()
  ;(Array.isArray(definitions) ? definitions : []).forEach((item) => {
    const normalizedCode = normalizeCode(item?.code)
    if (!normalizedCode) {
      return
    }
    lookup.set(normalizedCode, normalizeText(item?.description))
  })
  return lookup
}

const buildPrequelStatusStats = (game, gameTeam) => {
  const prequels = getGamePrequels(game)
  const progresses = getGameTeamPrequelProgresses(gameTeam, prequels)
  const enabledPrequels = prequels.filter((item) => item.enabled)
  const progress = {
    attempts: progresses.flatMap((item) => item.attempts),
    wrongCodes: progresses.flatMap((item) => item.wrongCodes),
    appliedAdjustments: progresses.flatMap((item) => item.appliedAdjustments),
    appliedStoryEffects: progresses.flatMap((item) => item.appliedStoryEffects),
    wrongPenaltyAppliedCount: progresses.reduce(
      (sum, item) => sum + (Number(item.wrongPenaltyAppliedCount) || 0),
      0,
    ),
  }

  if (enabledPrequels.length === 0) {
    return {
      enabled: false,
      mode: 'multi_hit',
      isClosed: false,
      closedReason: null,
      attemptsCount: 0,
      wrongCodesCount: 0,
      wrongPenaltyAppliedCount: 0,
      bonusItems: [],
      penaltyItems: [],
      wrongLimitPenaltyItems: [],
      storyEffects: [],
      bonusValue: 0,
      penaltyValue: 0,
      wrongPenaltyValue: 0,
    }
  }

  const bonusItems = progress.appliedAdjustments
    .filter((item) => item?.type === 'bonus')
    .map((item) => ({
      code: normalizeText(item?.code),
      description: normalizeText(item?.description),
      value: Number(item?.value) || 0,
      createdAt: normalizeIsoDate(item?.createdAt),
      source: normalizeText(item?.source),
    }))

  const penaltyItems = progress.appliedAdjustments
    .filter(
      (item) => item?.type === 'penalty' && item?.source !== 'wrong_attempts_limit',
    )
    .map((item) => ({
      code: normalizeText(item?.code),
      description: normalizeText(item?.description),
      value: Number(item?.value) || 0,
      createdAt: normalizeIsoDate(item?.createdAt),
      source: normalizeText(item?.source),
    }))

  const wrongLimitPenaltyItems = progress.appliedAdjustments
    .filter(
      (item) => item?.type === 'penalty' && item?.source === 'wrong_attempts_limit',
    )
    .map((item) => ({
      code: normalizeText(item?.code),
      description: normalizeText(item?.description),
      value: Number(item?.value) || 0,
      createdAt: normalizeIsoDate(item?.createdAt),
      source: normalizeText(item?.source),
    }))

  const storyEffects = progress.appliedStoryEffects.map((item) => ({
    type: normalizeText(item?.type),
    label: normalizeText(item?.label),
    code: normalizeText(item?.code),
    source: normalizeText(item?.source),
    itemId: normalizeText(item?.itemId),
    nodeId: normalizeText(item?.nodeId),
    flagKey: normalizeText(item?.flagKey),
    flagValue: item?.flagValue !== false,
    value: Number(item?.value) || 0,
    appliedAt: normalizeIsoDate(item?.appliedAt),
  }))

  return {
    enabled: true,
    mode: enabledPrequels.length === 1 ? enabledPrequels[0].mode : 'multi_hit',
    isClosed:
      enabledPrequels.length > 0 &&
      enabledPrequels.every((item) =>
        progresses.some(
          (progressItem) =>
            progressItem.prequelId === item.id && Boolean(progressItem.completedAt),
        ),
      ),
    closedReason: null,
    attemptsCount: progress.attempts.length,
    wrongCodesCount: progress.wrongCodes.length,
    wrongPenaltyAppliedCount: Number(progress.wrongPenaltyAppliedCount) || 0,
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
    items: enabledPrequels.map((item) => {
      const itemProgress = progresses.find(
        (progressItem) => progressItem.prequelId === item.id,
      )
      return {
        prequelId: item.id,
        title: item.title,
        completedAt: itemProgress?.completedAt || null,
        foundMainCodesCount: itemProgress?.foundMainCodes?.length || 0,
        attemptsCount: itemProgress?.attempts?.length || 0,
      }
    }),
  }
}

const normalizeFoundCodeItems = (values, descriptionLookup) => {
  const unique = new Set()
  const lookup =
    descriptionLookup instanceof Map ? descriptionLookup : new Map()

  return (Array.isArray(values) ? values : [])
    .map((value) => {
      const code = resolveCodeDisplay(value)
      const normalized = normalizeCode(code)
      if (!normalized) {
        return null
      }
      if (unique.has(normalized)) {
        return null
      }
      unique.add(normalized)
      return {
        code,
        description: lookup.get(normalized) || '',
      }
    })
    .filter(Boolean)
}

export async function GET(request) {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    return NextResponse.json(
      { success: false, error: 'Необходима авторизация' },
      { status: 401 },
    )
  }

  const userRole =
    typeof session.user.role === 'string'
      ? session.user.role.trim().toLowerCase()
      : ''

  const requestUrl = new URL(request.url)
  const gameId = requestUrl.searchParams.get('gameId')
  const isTaskLocksView = requestUrl.searchParams.get('view') === 'task-locks'

  if (!gameId || typeof gameId !== 'string' || !gameId.trim()) {
    return NextResponse.json(
      { success: false, error: 'Не указан идентификатор игры' },
      { status: 400 },
    )
  }

  try {
    const db = await dbConnectGlobal()
    if (!db) {
      throw new Error('Не удалось подключиться к базе данных')
    }

    const GamesModel = db.model('Games')
    const GamesTeamsModel = db.model('GamesTeams')

    if (isTaskLocksView) {
      const game = await GamesModel.findById(gameId.trim())
        .select({
          status: 1,
          type: 1,
          'tasks._id': 1,
          'tasks.variantConfig.enabled': 1,
          'tasks.itemRewards': 1,
          'tasks.outcomeRewards': 1,
          'tasks.taskDuration': 1,
          'tasks.clueIntervals': 1,
          'classicItems.id': 1,
          'classicTriggers.id': 1,
          clueIntervals: 1,
          creatorUserId: 1,
          creatorTelegramId: 1,
          moderators: 1,
        })
        .lean()

      if (!game) {
        return NextResponse.json({ success: false, error: 'Игра не найдена' }, { status: 404 })
      }
      if (!canManageGame({ session, game })) {
        return NextResponse.json({ success: false, error: 'Нет доступа к этой игре' }, { status: 403 })
      }

      const isStarted = game.status === 'started'
      const teams = isStarted
        ? await GamesTeamsModel.find({ gameId: gameId.trim() }).select(gameTeamTaskProgressFields).lean()
        : []
      return NextResponse.json({
        success: true,
        data: {
          startedTaskIds: getStartedGameTaskIds(game.tasks, teams),
          taskCountLocked: isStarted && (hasClassicVariants(game) || hasCustomTaskTiming(game) || teams.some((team) => team.taskSequence?.length)),
        },
      })
    }

    const TeamsModel = db.model('Teams')
    const TeamsUsersModel = db.model('TeamsUsers')
    const UsersModel = db.model('Users')

    const game = await GamesModel.findById(gameId.trim())
      .select({
        _id: 1,
        name: 1,
        status: 1,
        type: 1,
        taskDistributionMode: 1,
        dateStartFact: 1,
        taskTheme: 1,
        taskDuration: 1,
        cluesDuration: 1,
        clueIntervals: 1,
        breakDuration: 1,
        taskFailurePenalty: 1,
        manyCodesPenalty: 1,
        tasks: 1,
        classicItems: 1,
        classicTriggers: 1,
        prequel: 1,
        prequels: 1,
        moderators: 1,
      })
      .lean()

    if (!game?._id) {
      return NextResponse.json(
        { success: false, error: 'Игра не найдена' },
        { status: 404 },
      )
    }

    const currentUserId = normalizeStringId(
      session.user.globalUserId ?? session.user.userId ?? session.user._id,
    )
    if (
      !canAccessGameAsModerator({
        userRole,
        currentUserId,
        game,
      })
    ) {
      return NextResponse.json(
        { success: false, error: 'Нет доступа к этой игре' },
        { status: 403 },
      )
    }

    const normalizedGameStatus =
      typeof game.status === 'string' ? game.status.trim().toLowerCase() : ''
    if (
      normalizedGameStatus !== 'started' &&
      normalizedGameStatus !== 'finished' &&
      normalizedGameStatus !== 'closed'
    ) {
      return NextResponse.json(
        { success: false, error: 'Статистика доступна только для начатых или завершённых игр' },
        { status: 400 },
      )
    }

    const taskDuration = game.taskDuration ?? 3600
    const cluesDuration = game.cluesDuration ?? 1200
    const breakDuration = game.breakDuration ?? 0
    const tasksCount = Array.isArray(game.tasks) ? game.tasks.length : 0

    let gameTeams = await GamesTeamsModel.find({
      gameId: gameId.trim(),
    }).lean()

    if (normalizedGameStatus === 'started') {
      const statusCheckedAt = new Date()
      gameTeams = await Promise.all(
        gameTeams.map((gameTeam) => hasClassicVariants(game)
          ? (gameTeam.startTime?.some(Boolean) ? processClassicVariants({ game, gameTeam, gamesTeamsModel: GamesTeamsModel, now: statusCheckedAt }).then((result) => result.gameTeam) : Promise.resolve(gameTeam))
          : syncGameTeamProgressForStatus({
            game,
            gameTeam,
            gamesTeamsModel: GamesTeamsModel,
            now: statusCheckedAt,
          }),
        ),
      )
    }
    const teamIds = gameTeams
      .map((gt) => toStringId(gt?.teamId))
      .filter(Boolean)
    const unreadMessagesByTeamId = await fetchUnreadTeamMessageCounts({
      db,
      gameId: gameId.trim(),
    })

    const teams =
      teamIds.length > 0
        ? await TeamsModel.find({ _id: { $in: teamIds } })
            .select({ _id: 1, name: 1 })
            .lean()
        : []

    const teamsById = teams.reduce((acc, t) => {
      acc[toStringId(t._id)] = t
      return acc
    }, {})

    const teamMembersByTeamId = new Map()
    if (teamIds.length > 0) {
      const memberships = await TeamsUsersModel.find({ teamId: { $in: teamIds } })
        .select({ _id: 1, teamId: 1, userId: 1, userTelegramId: 1, role: 1 })
        .lean()

      const membershipUserIds = Array.from(
        new Set(
          memberships
            .map((item) => normalizeStringId(item?.userId))
            .filter(Boolean),
        ),
      )
      const membershipTelegramIds = Array.from(
        new Set(
          memberships
            .map((item) => normalizeTelegramId(item?.userTelegramId))
            .filter((value) => Number.isFinite(value)),
        ),
      )

      const userFilter = {
        $or: [
          ...(membershipUserIds.length > 0
            ? [{ _id: { $in: membershipUserIds } }]
            : []),
          ...(membershipTelegramIds.length > 0
            ? [{ telegramId: { $in: membershipTelegramIds } }]
            : []),
        ],
      }
      const users =
        userFilter.$or.length > 0
          ? await UsersModel.find(userFilter)
              .select({ _id: 1, name: 1, username: 1, phone: 1, telegramId: 1 })
              .lean()
          : []

      const userById = new Map()
      const userByTelegramId = new Map()
      users.forEach((user) => {
        const userId = normalizeStringId(user?._id)
        if (userId) {
          userById.set(userId, user)
        }
        const telegramId = normalizeTelegramId(user?.telegramId)
        if (Number.isFinite(telegramId)) {
          userByTelegramId.set(String(telegramId), user)
        }
      })

      memberships.forEach((membership) => {
        const teamId = normalizeStringId(membership?.teamId)
        if (!teamId) {
          return
        }

        const membershipUserId = normalizeStringId(membership?.userId)
        const membershipTelegramId = normalizeTelegramId(membership?.userTelegramId)
        const user =
          (membershipUserId ? userById.get(membershipUserId) : null) ||
          (Number.isFinite(membershipTelegramId)
            ? userByTelegramId.get(String(membershipTelegramId))
            : null) ||
          null

        const member = {
          id: normalizeStringId(user?._id) || membershipUserId || '',
          role: normalizeText(membership?.role) || 'participant',
          name:
            normalizeText(user?.name) ||
            normalizeText(user?.username) ||
            (Number.isFinite(membershipTelegramId)
              ? `Участник ${membershipTelegramId}`
              : 'Участник'),
          username: normalizeText(user?.username),
          phone: normalizeText(user?.phone),
          telegramId: Number.isFinite(normalizeTelegramId(user?.telegramId))
            ? String(normalizeTelegramId(user.telegramId))
            : Number.isFinite(membershipTelegramId)
              ? String(membershipTelegramId)
              : '',
        }

        const currentMembers = teamMembersByTeamId.get(teamId) || []
        currentMembers.push(member)
        teamMembersByTeamId.set(teamId, currentMembers)
      })
    }

    const now = new Date()

    const sourceGame = game
    const teamsStatus = gameTeams.map((gt) => {
      const game = resolveClassicGame(sourceGame, gt)
      const teamId = toStringId(gt.teamId)
      const team = teamsById[teamId]
      const activeTaskStep = Number.isInteger(gt.activeNum) ? gt.activeNum : 0
      const taskSequence = getTeamTaskSequence(game, gt)
      const activeTaskIndexRaw = getTaskIndexForStep(game, gt, activeTaskStep)
      const activeTaskIndex =
        activeTaskIndexRaw !== null ? activeTaskIndexRaw : tasksCount
      const nextTaskIndex = getTaskIndexForStep(game, gt, activeTaskStep + 1)
      const taskDuration = getTaskDurationSeconds(game, game.tasks?.[activeTaskIndex])
      const completedRouteTaskIndexes = new Set(
        taskSequence.slice(0, Math.max(activeTaskStep, 0)),
      )
      const startTime = Array.isArray(gt.startTime) ? gt.startTime : []
      const endTime = Array.isArray(gt.endTime) ? gt.endTime : []
      const findedCodes = Array.isArray(gt.findedCodes) ? gt.findedCodes : []
      const wrongCodes = Array.isArray(gt.wrongCodes) ? gt.wrongCodes : []
      const findedBonusCodes = Array.isArray(gt.findedBonusCodes)
        ? gt.findedBonusCodes
        : []
      const findedPenaltyCodes = Array.isArray(gt.findedPenaltyCodes)
        ? gt.findedPenaltyCodes
        : []
      const codeAttempts = Array.isArray(gt.codeAttempts)
        ? gt.codeAttempts.map(normalizeCodeAttemptEntry).filter(Boolean)
        : []
      const taskFailures = Array.isArray(gt.taskFailures)
        ? gt.taskFailures.map(normalizeTaskFailureEntry).filter(Boolean)
        : []
      const photos = Array.isArray(gt.photos) ? gt.photos : []
      const timeAddings = Array.isArray(gt.timeAddings) ? gt.timeAddings : []

      let startedTasks = 0
      startTime.forEach((t) => {
        if (t) {
          startedTasks += 1
        }
      })

      const currentFindedCodes = findedCodes[activeTaskIndex] ?? []
      const currentWrongCodes = wrongCodes[activeTaskIndex] ?? []
      const currentBonusCodes = findedBonusCodes[activeTaskIndex] ?? []
      const currentPenaltyCodes = findedPenaltyCodes[activeTaskIndex] ?? []
      const currentTaskSource = Array.isArray(game.tasks)
        ? game.tasks[activeTaskIndex]
        : null
      const activeTaskFailure = taskFailures.find(
        (item) => item.taskIndex === activeTaskIndex,
      )
      const bonusCodeDescriptionLookup = buildCodeDescriptionLookup(
        currentTaskSource?.bonusCodes,
      )
      const penaltyCodeDescriptionLookup = buildCodeDescriptionLookup(
        currentTaskSource?.penaltyCodes,
      )
      const currentBonusCodeItems = normalizeFoundCodeItems(
        currentBonusCodes,
        bonusCodeDescriptionLookup,
      )
      const currentPenaltyCodeItems = normalizeFoundCodeItems(
        currentPenaltyCodes,
        penaltyCodeDescriptionLookup,
      )
      const currentClueAdvanceSeconds = getClueAdvanceSecondsForTask({
        timeAddings,
        taskIndex: activeTaskIndex,
        task: currentTaskSource,
      })
      const currentForcedCluesCount = getForcedClueAddingsCountForTask({
        timeAddings,
        taskIndex: activeTaskIndex,
        task: currentTaskSource,
      })
      const getEffectiveTaskSeconds = (taskIndex, baseSeconds) => {
        const taskSource = Array.isArray(game.tasks)
          ? game.tasks[taskIndex]
          : null
        return (
          Math.max(0, Number(baseSeconds) || 0) +
          getTaskElapsedAdjustmentSeconds({
            timeAddings,
            taskIndex,
            task: taskSource,
          })
        )
      }

      const isActiveTaskFinished =
        activeTaskIndex >= tasksCount ||
        Boolean(endTime[activeTaskIndex]) ||
        Boolean(activeTaskFailure) ||
        (taskDuration > 0 && startTime[activeTaskIndex]
          ? getEffectiveTaskSeconds(
              activeTaskIndex,
              getSecondsBetween(startTime[activeTaskIndex], now),
            ) >= taskDuration
          : false)

      const isAllTasksStarted =
        startTime.length === tasksCount &&
        startTime.filter(Boolean).length === tasksCount
      const isTeamFinished =
        activeTaskStep >= tasksCount || (isAllTasksStarted && isActiveTaskFinished)
      const isTeamOnBreak =
        Boolean(breakDuration) && isActiveTaskFinished && !isTeamFinished

      const isActiveTaskFailed = isActiveTaskFinished
        ? !endTime[activeTaskIndex]
        : false
      const isActiveTaskFailedByCaptain =
        isActiveTaskFailed && activeTaskFailure?.source === 'captain'

      // Суммарное время
      let sumTimeSeconds = 0
      const routeIndexesForElapsed = taskSequence.slice(
        0,
        Math.min(activeTaskStep + 1, tasksCount),
      )
      for (const i of routeIndexesForElapsed) {
        if (!startTime[i]) {
          continue
        }
        if (i === activeTaskIndex) {
          if (isActiveTaskFinished && endTime[i]) {
            sumTimeSeconds += getEffectiveTaskSeconds(i, getSecondsBetween(startTime[i], endTime[i]))
          } else if (isActiveTaskFinished) {
            sumTimeSeconds += getTaskDurationSeconds(game, game.tasks[i])
          } else {
            sumTimeSeconds += getEffectiveTaskSeconds(
              i,
              getSecondsBetween(startTime[i], now),
            )
          }
        } else if (endTime[i]) {
          sumTimeSeconds += getEffectiveTaskSeconds(i, getSecondsBetween(startTime[i], endTime[i]))
        } else {
          sumTimeSeconds += getTaskDurationSeconds(game, game.tasks[i])
        }
      }

      // Время на текущем задании
      let currentTaskActualSeconds = 0
      let currentTaskSeconds = 0
      if (startTime[activeTaskIndex] && !isActiveTaskFinished) {
        currentTaskActualSeconds = Math.max(
          0,
          getSecondsBetween(startTime[activeTaskIndex], now),
        )
        currentTaskSeconds = getEffectiveTaskSeconds(
          activeTaskIndex,
          currentTaskActualSeconds,
        )
      }

      // Перерыв
      let breakTimeLeftSeconds = 0
      if (isTeamOnBreak) {
        const finishTime = endTime[activeTaskIndex]
          ? new Date(endTime[activeTaskIndex])
          : activeTaskFailure?.failedAt
            ? new Date(activeTaskFailure.failedAt)
          : startTime[activeTaskIndex]
            ? new Date(
                new Date(startTime[activeTaskIndex]).getTime() +
                  Math.max(taskDuration - currentClueAdvanceSeconds, 0) * 1000,
              )
            : now
        const afterEnd = getSecondsBetween(finishTime, now)
        breakTimeLeftSeconds = Math.max(0, breakDuration - afterEnd)
      }
      const isBreakFinishedWaitingForNextTask =
        isTeamOnBreak && breakTimeLeftSeconds <= 0

      // Время завершения текущего (предыдущего для периода перерыва) задания
      let completedTaskSeconds = 0
      if (startTime[activeTaskIndex] && isActiveTaskFinished) {
        if (endTime[activeTaskIndex]) {
          completedTaskSeconds = getEffectiveTaskSeconds(activeTaskIndex, getSecondsBetween(
            startTime[activeTaskIndex],
            endTime[activeTaskIndex],
          ))
        } else {
          completedTaskSeconds = taskDuration
        }
      }

      // Подсказки на текущем задании
      let cluesReceived = 0
      if (
        getClueTimesSeconds(game, game.tasks?.[activeTaskIndex]).length > 0 &&
        currentTaskSeconds > 0 &&
        !isActiveTaskFinished
      ) {
        cluesReceived = getTimedCluesCountForTask(game, game.tasks?.[activeTaskIndex], currentTaskSeconds)
      }
      cluesReceived = Math.min(game.tasks?.[activeTaskIndex]?.clues?.length || 0, Math.max(cluesReceived, Number(gt.forcedClues?.[activeTaskIndex]) || 0))
      const nextClueAt = getClueTimesSeconds(game, game.tasks?.[activeTaskIndex])[cluesReceived]
      const freeze = getActiveTaskFreeze({ timeAddings, task: currentTaskSource, taskIndex: activeTaskIndex })

      // Название текущего задания
      const currentTaskTitle =
        activeTaskIndex < tasksCount && Array.isArray(game.tasks)
          ? (game.tasks[activeTaskIndex]?.title ?? '')
          : ''
      const nextTaskTitle =
        nextTaskIndex !== null && Array.isArray(game.tasks)
          ? (game.tasks[nextTaskIndex]?.title ?? '')
          : ''

      // Фото для photo-игр
      const currentPhotosCount =
        game.type === 'photo' && photos[activeTaskIndex]
          ? Array.isArray(photos[activeTaskIndex]?.photos)
            ? photos[activeTaskIndex].photos.length
            : 0
          : 0

      const attemptsByTask = Array.from({ length: tasksCount }, (_, taskIndex) =>
        codeAttempts
          .filter((item) => item.taskIndex === taskIndex)
          .sort(sortAttemptsByTime),
      )

      const taskStats = Array.from({ length: tasksCount }, (_, taskIndex) => {
        const attempts = attemptsByTask[taskIndex]
        const mainCodesFound = normalizeCodesArray(findedCodes[taskIndex])
        const bonusCodesFound = normalizeCodesArray(findedBonusCodes[taskIndex])
        const penaltyCodesFound = normalizeCodesArray(
          findedPenaltyCodes[taskIndex],
        )
        const wrongCodesFound = normalizeCodesArray(wrongCodes[taskIndex])
        const taskSource = Array.isArray(game.tasks) ? game.tasks[taskIndex] : null
        const taskDuration = getTaskDurationSeconds(game, taskSource)
        const isCanceledTask = Boolean(taskSource?.canceled)
        const isBonusTask = Boolean(taskSource?.isBonusTask)
        const shouldCountInTotals = !isCanceledTask && !isBonusTask
        const hasConfiguredBonusCodes = Array.isArray(taskSource?.bonusCodes)
          ? taskSource.bonusCodes.length > 0
          : false
        const hasConfiguredPenaltyCodes = Array.isArray(taskSource?.penaltyCodes)
          ? taskSource.penaltyCodes.length > 0
          : false
        const penaltyByCodesSeconds = (Array.isArray(taskSource?.penaltyCodes)
          ? taskSource.penaltyCodes
          : []
        )
          .filter((item) => penaltyCodesFound.includes(normalizeCode(item?.code)))
          .reduce((acc, item) => acc + (Number(item?.penalty) || 0), 0)
        const bonusByCodesSeconds = (Array.isArray(taskSource?.bonusCodes)
          ? taskSource.bonusCodes
          : []
        )
          .filter((item) => bonusCodesFound.includes(normalizeCode(item?.code)))
          .reduce((acc, item) => acc + (Number(item?.bonus) || 0), 0)
        const manyCodesPenaltyLimit = Number(game?.manyCodesPenalty?.[0]) || 0
        const manyCodesPenaltySeconds = Number(game?.manyCodesPenalty?.[1]) || 0
        const taskFailurePenaltySecondsBase =
          Number(game?.taskFailurePenalty) || 0
        const penaltyByManyWrongSeconds =
          manyCodesPenaltyLimit > 0 && manyCodesPenaltySeconds > 0
            ? Math.floor(wrongCodesFound.length / manyCodesPenaltyLimit) *
              manyCodesPenaltySeconds
            : 0

        const startAt = normalizeIsoDate(startTime[taskIndex])
        const endAt = normalizeIsoDate(endTime[taskIndex])
        const startMs = startAt ? Date.parse(startAt) : Number.NaN
        const endMs = endAt ? Date.parse(endAt) : Number.NaN
        const taskRouteStep = taskSequence.indexOf(taskIndex)
        const nextRouteTaskIndex =
          taskRouteStep >= 0 ? taskSequence[taskRouteStep + 1] : taskIndex + 1
        const nextStartAt = normalizeIsoDate(startTime[nextRouteTaskIndex])
        const nextStartMs = nextStartAt ? Date.parse(nextStartAt) : Number.NaN
        const activeTaskIndexInt = Number.isInteger(activeTaskIndex)
          ? activeTaskIndex
          : tasksCount
        const taskFailure = taskFailures.find(
          (item) => item.taskIndex === taskIndex,
        )

        let completedSeconds = null
        const normalizedTaskDuration = Math.max(0, Math.floor(taskDuration || 0))

        if (taskFailure && Number.isFinite(startMs)) {
          completedSeconds = normalizedTaskDuration
        } else if (Number.isFinite(startMs) && Number.isFinite(endMs)) {
          completedSeconds = Math.max(
            0,
            Math.floor((endMs - startMs) / 1000) +
              getTaskElapsedAdjustmentSeconds({
                timeAddings,
                taskIndex,
                task: taskSource,
              }),
          )
          if (normalizedTaskDuration > 0) {
            completedSeconds = Math.min(completedSeconds, normalizedTaskDuration)
          }
        } else if (
          Number.isFinite(startMs) &&
          Number.isFinite(nextStartMs) &&
          nextStartMs >= startMs
        ) {
          const diffByNextStart = Math.max(
            0,
            Math.floor((nextStartMs - startMs) / 1000),
          )
          completedSeconds =
            normalizedTaskDuration > 0
              ? Math.min(
                  Math.max(
                    0,
                    diffByNextStart +
                      getTaskElapsedAdjustmentSeconds({
                        timeAddings,
                        taskIndex,
                        task: taskSource,
                      }),
                  ),
                  normalizedTaskDuration,
                )
              : Math.max(
                  0,
                  diffByNextStart +
                    getTaskElapsedAdjustmentSeconds({
                      timeAddings,
                      taskIndex,
                      task: taskSource,
                    }),
                )
        } else if (
          Number.isFinite(startMs) &&
          completedRouteTaskIndexes.has(taskIndex)
        ) {
          completedSeconds = normalizedTaskDuration
        } else if (Number.isFinite(startMs) && taskIndex === activeTaskIndexInt) {
          const elapsedForActiveTask = Math.max(
            0,
            Math.floor((Date.now() - startMs) / 1000),
          )
          completedSeconds =
            normalizedTaskDuration > 0
              ? Math.min(
                  Math.max(
                    0,
                    elapsedForActiveTask +
                      getTaskElapsedAdjustmentSeconds({
                        timeAddings,
                        taskIndex,
                        task: taskSource,
                      }),
                  ),
                  normalizedTaskDuration,
                )
              : Math.max(
                  0,
                  elapsedForActiveTask +
                    getTaskElapsedAdjustmentSeconds({
                      timeAddings,
                      taskIndex,
                      task: taskSource,
                    }),
                )
        }
        const isFailedTask =
          Number.isFinite(startMs) &&
          !Number.isFinite(endMs) &&
          (Boolean(taskFailure) ||
            completedRouteTaskIndexes.has(taskIndex) ||
            (Number.isFinite(completedSeconds) &&
              normalizedTaskDuration > 0 &&
              completedSeconds >= normalizedTaskDuration))
        const penaltyByTaskFailureSeconds =
          shouldCountInTotals && isFailedTask
            ? Math.max(0, taskFailurePenaltySecondsBase)
            : 0

        const enrichCodes = (codes, category) =>
          codes.map((code) => {
            const matched = attempts.find(
              (entry) =>
                entry.scope !== 'game' &&
                entry.category === category &&
                entry.status === 'accepted' &&
                entry.code === code,
            )
            return {
              code,
              enteredAt: matched?.createdAt || null,
              source: matched?.source || null,
            }
          })

        const getAcceptedGameCodes = (category) =>
          attempts
            .filter((entry) =>
              entry.scope === 'game' && entry.category === category && entry.status === 'accepted',
            )
            .map((entry) => ({
              code: entry.code,
              enteredAt: entry.createdAt,
              source: entry.source,
              scope: entry.scope,
            }))

        const wrongAttemptsWithTime = attempts
          .filter((entry) =>
            entry.scope !== 'game' && (entry.status === 'rejected' || entry.category === 'wrong'),
          )
          .map((entry) => ({
            code: entry.code,
            enteredAt: entry.createdAt || null,
            source: entry.source || null,
          }))

        if (wrongAttemptsWithTime.length === 0 && wrongCodesFound.length > 0) {
          wrongCodesFound.forEach((code) => {
            wrongAttemptsWithTime.push({
              code,
              enteredAt: null,
              source: null,
            })
          })
        }

        return {
          taskIndex,
          taskTitle: normalizeText(game.tasks?.[taskIndex]?.title) || 'Без названия',
          taskType: taskSource?.type,
          isBonusTask,
          taskDurationSeconds: getTaskDurationSeconds(game, taskSource),
          variantTitle: taskSource?.variantTitle || '',
          requiredCodesCount: resolveRequiredMainCodesCount(taskSource),
          startedAt: startAt,
          endedAt: endAt,
          completedSeconds,
          isFailedTask,
          failedByCaptain: taskFailure?.source === 'captain',
          failedByTimeout: taskFailure?.source === 'timeout',
          failedAt: taskFailure?.failedAt || null,
          failureSource: taskFailure?.source || null,
          penaltyByTaskFailureSeconds,
          penaltyByCodesSeconds,
          penaltyByManyWrongSeconds,
          bonusByCodesSeconds,
          timeBonuses: timeAddings.filter((adding) => ['item_time_rewind', 'item_time_freeze'].includes(adding.source) && isTimeAddingForTask(adding, taskIndex, taskSource)).map((adding) => ({ name: adding.name, seconds: Math.abs(getTimeAddingSeconds(adding, endAt || game.dateEndFact || now)), createdAt: adding.createdAt })),
          virtualCodesCount: getVirtualMainCodesCount(gt, taskSource, taskIndex),
          completionSource: getClassicItemStage(gt, taskSource, taskIndex)?.completionSource || null,
          itemEffects: (gt.classicProgress?.history || []).filter((event) => ['item_used', 'penalty_blocked'].includes(event.type) && event.stageId === String(taskSource?.stageKey || taskSource?._id || taskSource?.id || taskIndex)).map((event) => ({ key: event.key, title: event.itemTitle, description: event.description || event.itemTitle, at: event.at })),
          hasConfiguredBonusCodes,
          hasConfiguredPenaltyCodes,
          mainCodes: enrichCodes(mainCodesFound, 'main'),
          bonusCodes: [...enrichCodes(bonusCodesFound, 'bonus'), ...getAcceptedGameCodes('bonus')],
          penaltyCodes: [...enrichCodes(penaltyCodesFound, 'penalty'), ...getAcceptedGameCodes('penalty')],
          wrongCodes: wrongAttemptsWithTime,
        }
      })

      const completedTasksCount = taskStats.filter(
        (task) => Number.isFinite(task.completedSeconds),
      ).length
      const totalTasksTimeSeconds = taskStats.reduce(
        (acc, task) => acc + (Number(task.completedSeconds) || 0),
        0,
      )
      const bonusTasksTimeSeconds = game.type === 'classic'
        ? taskStats.reduce((sum, task) => sum + (task.isBonusTask ? Number(task.completedSeconds) || 0 : 0), 0)
        : 0
      const totalCodesPenaltySeconds = taskStats.reduce(
        (acc, task) =>
          acc +
          (Number(task.penaltyByTaskFailureSeconds) || 0) +
          (Number(task.penaltyByCodesSeconds) || 0) +
          (Number(task.penaltyByManyWrongSeconds) || 0),
        0,
      )
      const totalCodesBonusSeconds = taskStats.reduce(
        (acc, task) => acc + (Number(task.bonusByCodesSeconds) || 0),
        0,
      )
      const timeAddingsNormalized = Array.isArray(gt.timeAddings)
        ? gt.timeAddings
            .filter(
              (item) =>
                normalizeTimeAddingScope(item) === 'total_adjustment' &&
                shouldShowTimeAddingInAdjustments(item),
            )
            .map((item) => {
              const seconds = Number(item?.time)
              if (!Number.isFinite(seconds) || seconds === 0) {
                return null
              }
              return {
                seconds,
                name: normalizeText(item?.name),
                taskIndex: Number.isInteger(item?.taskIndex) ? item.taskIndex : null,
              }
            })
            .filter(Boolean)
        : []
      const totalAddingsPenaltySeconds = timeAddingsNormalized.reduce(
        (acc, item) => (item.seconds > 0 ? acc + item.seconds : acc),
        0,
      )
      const totalAddingsBonusSeconds = timeAddingsNormalized.reduce(
        (acc, item) => (item.seconds < 0 ? acc + Math.abs(item.seconds) : acc),
        0,
      )
      const prequelStats = buildPrequelStatusStats(game, gt)
      const totalPrequelPenaltySeconds =
        (Number(prequelStats.penaltyValue) || 0) +
        (Number(prequelStats.wrongPenaltyValue) || 0)
      const totalPrequelBonusSeconds = Number(prequelStats.bonusValue) || 0
      const totalPenaltySeconds =
        totalCodesPenaltySeconds +
        totalAddingsPenaltySeconds +
        totalPrequelPenaltySeconds
      const totalBonusSeconds =
        totalCodesBonusSeconds +
        totalAddingsBonusSeconds +
        totalPrequelBonusSeconds
      const finalSeconds = totalTasksTimeSeconds - bonusTasksTimeSeconds + totalPenaltySeconds - totalBonusSeconds
      const totalFinalSeconds = game.type === 'classic' ? finalSeconds : Math.max(0, finalSeconds)
      const totalAcceptedCodesCount = taskStats.reduce(
        (acc, task) =>
          acc +
          task.mainCodes.length +
          task.bonusCodes.length +
          task.penaltyCodes.length,
        0,
      )
      const totalWrongCodesCount = taskStats.reduce(
        (acc, task) => acc + task.wrongCodes.length,
        0,
      )

      return {
        teamId,
        gameTeamId: toStringId(gt?._id),
        classicInventory: classicPublicInventory(sourceGame, gt),
        classicStages: gt.classicProgress?.stages || [],
        classicHistory: (gt.classicProgress?.history || []).map((event) => ({ ...event, items: (event.items || []).map((item) => ({ ...item, title: sourceGame.classicItems?.find((entry) => entry.id === item.itemId)?.title || '' })) })),
        selectedTaskPreview: game.tasks?.[activeTaskIndex] ? normalizeTaskPreview(game.tasks[activeTaskIndex], activeTaskIndex, game.taskTheme) : null,
        selectedVariantTitle: game.tasks?.[activeTaskIndex]?.variantTitle || '',
        isChoosingVariant: Boolean(sourceGame.tasks?.[activeTaskIndex]?.variantConfig?.enabled && !game.tasks?.[activeTaskIndex]?.selectedVariantId && !gt.taskFailures?.some((entry) => entry.taskIndex === activeTaskIndex)),
        teamName: team?.name ?? 'Без названия',
        unreadTeamMessagesCount: Number(unreadMessagesByTeamId[teamId] || 0),
        members: teamMembersByTeamId.get(teamId) || [],
        activeTaskStep,
        activeTaskIndex,
        taskSequence,
        taskSequenceLabels: taskSequence.map((taskIndex, step) => ({
          step,
          taskIndex,
          taskNumber: taskIndex + 1,
          title: normalizeText(game.tasks?.[taskIndex]?.title),
        })),
        startedTasks,
        currentTaskTitle,
        nextTaskTitle,
        findedCodesCount: getClassicFoundMainCodesCount(gt, currentTaskSource, activeTaskIndex),
        findedCodes: currentFindedCodes,
        wrongCodesCount: currentWrongCodes.length,
        wrongCodes: currentWrongCodes,
        bonusCodesCount: currentBonusCodes.length,
        bonusCodes: currentBonusCodes,
        bonusCodeItems: currentBonusCodeItems,
        penaltyCodesCount: currentPenaltyCodes.length,
        penaltyCodes: currentPenaltyCodes,
        penaltyCodeItems: currentPenaltyCodeItems,
        isTeamFinished,
        isTeamOnBreak,
        isActiveTaskFinished,
        isActiveTaskFailed,
        isActiveTaskFailedByCaptain,
        sumTimeSeconds,
        currentTaskActualSeconds,
        currentTaskSeconds,
        freezeRemainingSeconds: freeze ? Math.max(0, Math.ceil((new Date(freeze.createdAt).getTime() + Math.abs(freeze.time) * 1000 - Date.now()) / 1000)) : 0,
        taskDurationSeconds: taskDuration,
        nextClueInSeconds: Number.isFinite(nextClueAt) ? Math.max(0, nextClueAt - currentTaskSeconds) : null,
        breakTimeLeftSeconds,
        completedTaskSeconds,
        isBreakFinishedWaitingForNextTask,
        cluesReceived,
        forcedCluesReceived: currentForcedCluesCount,
        currentPhotosCount,
        teamProgressStats: {
          totalTimeBonusSeconds: taskStats.reduce((sum, task) => sum + task.timeBonuses.reduce((value, item) => value + item.seconds, 0), 0),
          completedTasksCount,
          totalTasksCount: tasksCount,
          totalTasksTimeSeconds,
          totalPenaltySeconds,
          totalBonusSeconds,
          totalFinalSeconds,
          totalCodesPenaltySeconds,
          totalCodesBonusSeconds,
          totalAddingsPenaltySeconds,
          totalAddingsBonusSeconds,
          totalPrequelPenaltySeconds,
          totalPrequelBonusSeconds,
          totalAcceptedCodesCount,
          totalWrongCodesCount,
          prequel: prequelStats,
          tasks: taskStats,
        },
      }
    })

    teamsStatus.sort(compareGameControlTeams)

    await Promise.all(
      gameTeams.map((gameTeam) => {
        const teamId = toStringId(gameTeam?.teamId)
        return notifyAgentsForGameTeamProgress({
          db,
          game,
          gameTeam,
          team: teamsById[teamId] || null,
        })
      }),
    )

    const taskTitles = Array.isArray(game.tasks)
      ? game.tasks.map((t) => t?.title ?? '')
      : []
    const tasksPreview = Array.isArray(game.tasks)
      ? game.tasks.map((task, index) => normalizeTaskPreview(task, index, game.taskTheme))
      : []

    return NextResponse.json(
      {
        success: true,
        data: {
          gameId: toStringId(game._id),
          gameName: game.name ?? '',
          gameStatus: game.status ?? '',
          gameType: game.type ?? 'classic',
          taskDistributionMode: normalizeTaskDistributionMode(game.taskDistributionMode),
          useCustomTaskPublicTitles: game.useCustomTaskPublicTitles === true,
          dateStartFact: game.dateStartFact ?? null,
          taskDuration,
          hasIndividualTaskDurations: game.tasks?.some((task) => task.taskDuration != null) || false,
          hasCustomClueSchedule: Array.isArray(game.clueIntervals) || game.tasks?.some((task) => Array.isArray(task.clueIntervals)) || false,
          cluesDuration,
          breakDuration,
          tasksCount,
          taskTitles,
          tasks: tasksPreview,
          taskOverview: buildGameTaskOverview({ tasks: game.tasks, teams: teamsStatus, taskDuration }),
          teams: teamsStatus,
          serverTime: now.toISOString(),
        },
      },
      { status: 200 },
    )
  } catch (error) {
    console.error('Failed to load game status', error)
    return NextResponse.json(
      { success: false, error: 'Не удалось загрузить статус игры' },
      { status: 500 },
    )
  }
}
import { hasClassicVariants, resolveClassicGame, classicPublicInventory } from '@helpers/classicVariants'
import processClassicVariants from '@server/processClassicVariants'
