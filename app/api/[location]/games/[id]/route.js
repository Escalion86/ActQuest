import { normalizeShowResultAudience } from '@helpers/cabinetGameVisibility'
import { collectSnapshotTeamIdsForUser } from '@helpers/gameParticipation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@server/auth/authOptions'
import { resolveSessionIdentity } from '@server/gameHistory/gameManageAccess'
import { normalizeMaxTeams } from '@helpers/gameRegistration'
import { normalizeTaskTheme } from '@helpers/taskThemes'
import { hasCustomTaskTiming } from '@helpers/taskTiming'
import { isTechnicalTask, normalizeGameTaskTypes } from '@helpers/classicGameRules'
import { getGameCodesValidationErrors, normalizeGameCodes } from '@helpers/gameCodes'
import CRUD from '@server/CRUD'
import dbConnectGlobal from '@utils/dbConnectGlobal'
import buildGameResultSnapshots from '@server/buildGameResultSnapshots'
import buildGameResultComputed from '@server/buildGameResultComputed'
import updateParticipantsClosedStats from '@server/updateParticipantsClosedStats'
import updateParticipantsRatings from '@server/updateParticipantsRatings'
import { deleteGameTeamMessagesForGame } from '@server/gameTeamMessages'
import fetchGameHistoryState from '@server/gameHistory/fetchGameHistoryState'
import recordGameHistoryEntry from '@server/gameHistory/recordGameHistoryEntry'
import buildGameHistorySnapshot from '@server/gameHistory/buildGameHistorySnapshot'
import sanitize from '@helpers/sanitize'
import stripUntitledTaskSpoilerSummary from '@helpers/stripUntitledTaskSpoilerSummary'
import { resolveClosedGameUpdateViolation } from '@helpers/closedGameUpdateProtection'
import {
  buildDefaultPrequel,
  hasPrequelAdjustments,
  normalizePrequelConfig,
  normalizePrequelStoryEffect,
} from '@helpers/normalizePrequel'
import {
  normalizeStoredTaskDistributionTemplate,
  normalizeTaskDistributionMode,
  validateTaskDistributionTemplate,
} from '@helpers/taskDistribution'
import { canAssignGameOrganizer } from '@helpers/gameOrganizer'
import { runLocationLegacyHandler } from '@app/api/_lib/runLocationLegacyHandler'
import { canManageGame } from '@server/gameHistory/gameManageAccess'
import sanitizeGameForPublicRead from '@helpers/sanitizeGameForPublicRead'
import protectStoryScenarioUpdate from '@helpers/protectStoryScenarioUpdate'
import { resolveParticipationMetricsTransition } from '@helpers/gameParticipation'
import { isIndividualGameStart } from '@helpers/gameRegistration'
import { equalGameStageRule, stageRuleFields } from '@server/buildGameStageResult'
import { getGameStageSummary } from '@server/getGameStageSummaries'
import { getStartedGameTaskIds, movesStartedGameTask } from '@server/startedGameTasks'
import { withGameRegistrationLock } from '@server/registerGameTeam'
import withGameTeamsLocked from '@server/withGameTeamsLocked'

const buildResetPayload = ({
  clearTimeAddings = true,
  clearPrequelProgress = true,
} = {}) => ({
  activeNum: 0,
  findedCodes: [],
  wrongCodes: [],
  findedPenaltyCodes: [],
  findedBonusCodes: [],
  codeAttempts: [],
  startTime: [],
  endTime: [],
  photos: [],
  forcedClues: [],
  taskFailures: [],
  ...(clearTimeAddings ? { timeAddings: [] } : {}),
  storyProgress: null,
  classicProgress: null,
  ...(clearPrequelProgress
    ? { prequelProgress: null, prequelProgresses: [] }
    : {}),
  timerId: null,
})

const hasResultSnapshots = (result) =>
  Array.isArray(result?.teams) &&
  result.teams.length > 0 &&
  Array.isArray(result?.gameTeams) &&
  result.gameTeams.length > 0 &&
  Array.isArray(result?.teamsUsers) &&
  result.teamsUsers.length > 0

const hasComputedResult = (result) =>
  result?.computed && typeof result.computed === 'object'

const getTaskRules = (tasks) => tasks.map((task) => ({
  id: task.id,
  stageKey: task.stageKey,
  taskDuration: task.taskDuration,
  clueIntervals: task.clueIntervals,
  variantConfig: task.variantConfig,
  itemRewards: task.itemRewards,
  outcomeRewards: task.outcomeRewards,
  triggerBlocks: task.triggerBlocks,
  variants: (Array.isArray(task.variants) ? task.variants : []).map((value) => {
    const { content, ...variant } = value || {}
    return {
      ...variant,
      itemRewards: content?.itemRewards ?? null,
      triggerBlocks: content?.triggerBlocks ?? [],
    }
  }),
})).sort((first, second) => first.id.localeCompare(second.id))

const getTechnicalTaskKeys = (game, taskIds) => {
  if (game.type !== 'classic') return []
  return (game.tasks || []).flatMap((task, index) => {
    const taskKey = String(task._id ?? task.stageKey ?? index).toLowerCase()
    if (taskIds && !taskIds.has(taskKey)) return []
    return [
      ...(isTechnicalTask(task) ? [JSON.stringify([taskKey])] : []),
      ...(task.variants || [])
        .filter((variant) => isTechnicalTask(variant?.content))
        .map((variant) => JSON.stringify([taskKey, variant.id])),
    ]
  }).sort()
}

const changesTechnicalTaskTypes = (before, after, taskIds) =>
  JSON.stringify(getTechnicalTaskKeys(before, taskIds)) !==
  JSON.stringify(getTechnicalTaskKeys(after, taskIds))

const isObjectIdLike = (value) =>
  typeof value === 'string' && /^[a-f\d]{24}$/i.test(value.trim())

const normalizeTelegramId = (value) => {
  const numeric = Number(value)
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return null
  }

  return Math.trunc(numeric)
}

const decodeHtmlEntities = (value) => {
  let result = typeof value === 'string' ? value : ''
  for (let index = 0; index < 3; index += 1) {
    const decoded = result
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&amp;/gi, '&')
    if (decoded === result) {
      break
    }
    result = decoded
  }
  return result
}

const sanitizeTaskMedia = (media = []) =>
  (Array.isArray(media) ? media : [])
    .map((item) => ({
      ...item,
      url: decodeHtmlEntities(item?.url),
      title: decodeHtmlEntities(item?.title),
    }))
    .map((item, index) => ({
      id:
        typeof item?.id === 'string' && item.id.trim().length > 0
          ? item.id.trim()
          : `task-media-${index}`,
      type:
        item?.type === 'audio' ? 'audio' : item?.type === 'video' ? 'video' : 'image',
      url: typeof item?.url === 'string' ? item.url.trim() : '',
      mime: typeof item?.mime === 'string' ? item.mime.trim() : '',
      size: Number(item?.size) || 0,
      duration: Number(item?.duration) || 0,
      path: typeof item?.path === 'string' ? item.path.trim() : '',
      title: typeof item?.title === 'string' ? item.title.trim() : '',
    }))
    .filter((item) => item.url !== '')

const stripHtmlToPlainText = (value) =>
  stripUntitledTaskSpoilerSummary(value)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\r?\n[ \t]+/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

const sanitizeTasksRichContent = (tasks = []) =>
  (Array.isArray(tasks) ? tasks : []).map((task) => ({
    ...task,
    ...(Array.isArray(task?.triggerBlocks) ? {
      triggerBlocks: task.triggerBlocks.map((block) => ({
          id: block?.id,
          triggerId: block?.triggerId,
          contentRich: typeof block?.contentRich === 'string' ? sanitize(block.contentRich) : '',
        })),
    } : {}),
    variants: (Array.isArray(task?.variants) ? task.variants : []).map((variant) => ({
      ...variant,
      content: sanitizeTasksRichContent([{ ...variant.content, variants: [] }])[0],
    })),
    howToSolve:
      typeof task?.howToSolve === 'string' ? task.howToSolve.trim() : '',
    taskRich:
      typeof task?.taskRich === 'string' && task.taskRich.trim().length > 0
        ? sanitize(task.taskRich)
        : '',
    clues: (Array.isArray(task?.clues) ? task.clues : []).map((clue) => {
      const clueRichRaw = typeof clue?.clueRich === 'string' ? clue.clueRich.trim() : ''
      const clueRich = clueRichRaw ? sanitize(clueRichRaw) : ''
      const cluePlainRaw = typeof clue?.clue === 'string' ? clue.clue : ''
      const cluePlain = cluePlainRaw.trim() || stripHtmlToPlainText(clueRich)

      return {
        ...clue,
        clue: cluePlain,
        clueRich,
      }
    }),
    postMessageRich:
      typeof task?.postMessageRich === 'string' &&
      task.postMessageRich.trim().length > 0
        ? sanitize(task.postMessageRich)
        : '',
    postMessage:
      typeof task?.postMessage === 'string' && task.postMessage.trim().length > 0
        ? task.postMessage.trim()
        : stripHtmlToPlainText(task?.postMessageRich),
    postMessageMedia: sanitizeTaskMedia(task?.postMessageMedia),
    taskMedia: sanitizeTaskMedia(task?.taskMedia),
  }))

const sanitizeGameDescriptionContent = (gameData = {}) => {
  const descriptionRichRaw =
    typeof gameData?.descriptionRich === 'string' ? gameData.descriptionRich.trim() : ''
  const descriptionRich = descriptionRichRaw ? sanitize(descriptionRichRaw) : ''
  const descriptionPlainRaw = typeof gameData?.description === 'string' ? gameData.description : ''
  const descriptionPlain = descriptionPlainRaw.trim() || stripHtmlToPlainText(descriptionRich)

  return {
    description: descriptionPlain,
    descriptionRich,
    descriptionMedia: sanitizeTaskMedia(gameData?.descriptionMedia),
  }
}

const normalizeCodeDuplicateKey = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()

const sanitizePrequelCodeItems = (items = [], kind = 'bonus') => {
  const seenCodes = new Set()

  return (Array.isArray(items) ? items : [])
    .map((item, index) => {
      const normalizedCode = String(item?.code || '').trim()
      if (!normalizedCode) {
        return null
      }

      const duplicateKey = normalizeCodeDuplicateKey(normalizedCode)
      if (seenCodes.has(duplicateKey)) {
        return null
      }
      seenCodes.add(duplicateKey)

      return {
        ...(typeof item?._id === 'string' && item._id.trim()
          ? { _id: item._id.trim() }
          : {}),
        id:
          typeof item?.id === 'string' && item.id.trim().length > 0
            ? item.id.trim()
            : `prequel-${kind}-${index}`,
        code: normalizedCode,
        value: Number(item?.value ?? item?.bonus ?? item?.penalty) || 0,
        description:
          typeof item?.description === 'string' ? item.description.trim() : '',
        image: typeof item?.image === 'string' ? item.image.trim() : '',
        storyEffects: (Array.isArray(item?.storyEffects) ? item.storyEffects : []).map(
          normalizePrequelStoryEffect,
        ),
      }
    })
    .filter(Boolean)
}

const sanitizePrequelContent = (prequel = {}) => {
  const normalized = normalizePrequelConfig(prequel)
  const descriptionRichRaw =
    typeof prequel?.descriptionRich === 'string' ? prequel.descriptionRich.trim() : ''
  const descriptionRich = descriptionRichRaw ? sanitize(descriptionRichRaw) : ''
  const descriptionPlainRaw =
    typeof prequel?.description === 'string' ? prequel.description : ''
  const descriptionPlain =
    descriptionPlainRaw.trim() || stripHtmlToPlainText(descriptionRich)

  const bonusCodes = sanitizePrequelCodeItems(normalized.bonusCodes, 'bonus')
  const mainCodes = sanitizePrequelCodeItems(normalized.mainCodes, 'main')
  const penaltyCodes = sanitizePrequelCodeItems(
    normalized.penaltyCodes,
    'penalty',
  )

  const allCodes = [
    ...mainCodes.map((item) => ({ ...item, kind: 'основным' })),
    ...bonusCodes.map((item) => ({ ...item, kind: 'бонусным' })),
    ...penaltyCodes.map((item) => ({ ...item, kind: 'штрафным' })),
  ]
  const seenAcrossKinds = new Map()
  const duplicateAcrossKinds = allCodes.find((item) => {
    const key = normalizeCodeDuplicateKey(item.code)
    const previousKind = seenAcrossKinds.get(key)
    seenAcrossKinds.set(key, item.kind)
    return previousKind && previousKind !== item.kind
  })

  if (duplicateAcrossKinds) {
    const error = new Error(
      `Код приквела "${duplicateAcrossKinds.code}" не может одновременно быть бонусным и штрафным`,
    )
    error.name = 'ValidationError'
    throw error
  }

  const wrongAttemptsLimit =
    normalized.wrongAttemptsLimit !== null
      ? Math.max(1, Math.trunc(Number(normalized.wrongAttemptsLimit) || 0))
      : null

  return {
    ...buildDefaultPrequel(),
    id:
      typeof normalized.id === 'string' && normalized.id.trim()
        ? normalized.id.trim()
        : `prequel-${Date.now()}`,
    title:
      typeof normalized.title === 'string' ? normalized.title.trim() : '',
    enabled: Boolean(normalized.enabled),
    openAt: normalized.openAt,
    description: descriptionPlain,
    descriptionRich,
    descriptionMedia: sanitizeTaskMedia(normalized.descriptionMedia),
    mode: normalized.mode,
    mainCodes,
    requiredMainCodesCount:
      mainCodes.length > 0 &&
      Number.isInteger(Number(normalized.requiredMainCodesCount)) &&
      Number(normalized.requiredMainCodesCount) >= 1 &&
      Number(normalized.requiredMainCodesCount) <= mainCodes.length
        ? Number(normalized.requiredMainCodesCount)
        : null,
    completionBonus: {
      value: Number(normalized?.completionBonus?.value) || 0,
      description:
        typeof normalized?.completionBonus?.description === 'string'
          ? normalized.completionBonus.description.trim()
          : '',
      storyEffects: (
        Array.isArray(normalized?.completionBonus?.storyEffects)
          ? normalized.completionBonus.storyEffects
          : []
      ).map(normalizePrequelStoryEffect),
    },
    bonusCodes,
    penaltyCodes,
    wrongAttemptsLimit,
    wrongAttemptsPenalty: Number(normalized.wrongAttemptsPenalty) || 0,
    wrongAttemptsStoryEffects: (
      Array.isArray(normalized.wrongAttemptsStoryEffects)
        ? normalized.wrongAttemptsStoryEffects
        : []
    ).map(normalizePrequelStoryEffect),
  }
}

const sanitizePrequelCollection = (prequels) => {
  const seenIds = new Set()
  return (Array.isArray(prequels) ? prequels : []).map((item, index) => {
    const sanitized = sanitizePrequelContent(item)
    const requestedId = String(sanitized.id || '').trim()
    const id =
      requestedId && !seenIds.has(requestedId)
        ? requestedId
        : `prequel-${Date.now()}-${index}`
    seenIds.add(id)
    return {
      ...sanitized,
      id,
      title: sanitized.title || `Приквел ${index + 1}`,
    }
  })
}

const resolvePrequelResetMode = ({ updatePayload, gameTeams }) => {
  const teamDocs = Array.isArray(gameTeams) ? gameTeams : []
  const hasResolvedPrequel = teamDocs.some((gameTeam) =>
    hasPrequelAdjustments(gameTeam?.prequelProgress) ||
    (Array.isArray(gameTeam?.prequelProgresses) &&
      gameTeam.prequelProgresses.some(hasPrequelAdjustments)),
  )

  const requestedMode =
    typeof updatePayload?.prequelResetMode === 'string'
      ? updatePayload.prequelResetMode.trim().toLowerCase()
      : ''

  if (!hasResolvedPrequel) {
    return {
      hasResolvedPrequel,
      prequelResetMode: 'clear',
      clearPrequelProgress: true,
    }
  }

  const shouldKeepPrequelProgress =
    requestedMode === 'keep' || updatePayload?.keepPrequelProgressOnReset === true

  return {
    hasResolvedPrequel,
    prequelResetMode: shouldKeepPrequelProgress ? 'keep' : 'clear',
    clearPrequelProgress: !shouldKeepPrequelProgress,
  }
}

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

const normalizeAgentsForWrite = (agents = []) => {
  const seen = new Set()
  return (Array.isArray(agents) ? agents : [])
    .map((agent) =>
      normalizeStringId(
        typeof agent === 'string'
          ? agent
          : agent?.userId ?? agent?.id ?? agent?._id,
      ),
    )
    .filter((userId) => {
      if (!userId || seen.has(userId)) {
        return false
      }
      seen.add(userId)
      return true
    })
    .map((userId) => ({ userId, active: true }))
}

const normalizeAgentNotificationsForWrite = (value = {}) => ({
  onPreviousTask: value?.onPreviousTask !== false,
  onCurrentTask: value?.onCurrentTask !== false,
  onTaskCompleted: value?.onTaskCompleted === true,
  onAllTeamsPassed: value?.onAllTeamsPassed !== false,
})

const normalizeShowTasksAudience = (value) =>
  value === 'participants' ? 'participants' : 'all'

const normalizePaymentMode = (value) =>
  value === 'participant' ? 'participant' : 'team'

const normalizeParticipationMode = (value) =>
  value === 'player' ? 'player' : 'team'

const buildHistoryActorFromSession = (session) => ({
  userId:
    session?.user?.globalUserId ??
    session?.user?.userId ??
    session?.user?._id ??
    session?.user?.id ??
    null,
  telegramId:
    session?.user?.telegramId !== null && session?.user?.telegramId !== undefined
      ? String(session.user.telegramId).trim()
      : null,
  role: typeof session?.user?.role === 'string' ? session.user.role : '',
  name: typeof session?.user?.name === 'string' ? session.user.name : '',
})

const normalizeTaskAgentsForWrite = (tasks = [], allowedAgentIds = new Set()) =>
  (Array.isArray(tasks) ? tasks : []).map((task) => {
    const baseTask =
      task && typeof task.toObject === 'function' ? task.toObject() : task

    return {
      ...baseTask,
      agentUserIds: (Array.isArray(baseTask?.agentUserIds)
        ? baseTask.agentUserIds
        : []
      )
        .map((userId) => normalizeStringId(userId))
        .filter((userId, index, list) => {
          if (!userId || !allowedAgentIds.has(userId)) {
            return false
          }
          return list.indexOf(userId) === index
        }),
    }
  })

const normalizeStoryNodeAgentsForWrite = (
  storyNodes = [],
  allowedAgentIds = new Set(),
) =>
  (Array.isArray(storyNodes) ? storyNodes : []).map((node) => {
    const baseNode =
      node && typeof node.toObject === 'function' ? node.toObject() : node

    return {
      ...baseNode,
      agentUserIds: (Array.isArray(baseNode?.agentUserIds)
        ? baseNode.agentUserIds
        : []
      )
        .map((userId) => normalizeStringId(userId))
        .filter((userId, index, list) => {
          if (!userId || !allowedAgentIds.has(userId)) {
            return false
          }
          return list.indexOf(userId) === index
        }),
    }
  })

const execute = (request, params) =>
  runLocationLegacyHandler({
    request,
    params,
    handler: async (req, res) => {
      if (req.method === 'GET') {
        const {
          query: { id, location },
        } = req

        if (!location || !id) {
          return res.status(400).json({
            success: false,
            error: 'Не указан идентификатор игры или площадки',
          })
        }

        try {
          const db = await dbConnectGlobal()
          if (!db) {
            return res
              .status(503)
              .json({ success: false, error: 'Нет подключения к базе данных' })
          }

          const Games = db.model('Games')
          let existingGame = await Games.findById(id)

          if (!existingGame) {
            return res.status(404).json({ success: false, error: 'Игра не найдена' })
          }

          const existingGameLocation =
            typeof existingGame.location === 'string'
              ? existingGame.location.trim().toLowerCase()
              : null
          const requestedLocation = String(location).trim().toLowerCase()
          if (existingGameLocation && existingGameLocation !== requestedLocation) {
            return res.status(404).json({ success: false, error: 'Игра не найдена' })
          }
          const normalizedStatus = String(existingGame.status || '').toLowerCase()

          if (
            (normalizedStatus === 'finished' || normalizedStatus === 'closed') &&
            hasResultSnapshots(existingGame?.result) &&
            !hasComputedResult(existingGame?.result)
          ) {
            const built = await buildGameResultComputed({
              game: existingGame?.toObject ? existingGame.toObject() : existingGame,
            })

            existingGame = await Games.findByIdAndUpdate(
              id,
              {
                result: {
                  ...(existingGame.result && typeof existingGame.result === 'object'
                    ? existingGame.result
                    : {}),
                  teamsPlaces: built.teamsPlaces,
                  computed: built.computed,
                },
              },
              { returnDocument: 'after', runValidators: true },
            )
          }

          const session = await getServerSession(authOptions)
          const identity = resolveSessionIdentity(session)
          const stage = await getGameStageSummary(db, existingGame)
          const viewer = {
            canViewRestrictedGameInfo: canManageGame({ session, game: existingGame }),
            releaseStageContent: stage?.isReleased === true,
            hasUserParticipation: collectSnapshotTeamIdsForUser({
              game: existingGame, userId: identity.userId,
            }).length > 0,
          }
          return res.status(200).json({
            success: true,
            data: sanitizeGameForPublicRead(existingGame, viewer),
          })
        } catch (error) {
          console.error('Failed to read public game', { error, gameId: id, location })
          return res
            .status(500)
            .json({ success: false, error: 'Не удалось получить данные игры' })
        }
      }

      if (req.method === 'DELETE') {
        const {
          query: { id, location },
        } = req

        if (!location || !id) {
          return res
            .status(400)
            .json({ success: false, error: 'Не указан идентификатор игры или площадки' })
        }

        try {
          const db = await dbConnectGlobal()
          if (!db) {
            return res
              .status(500)
              .json({ success: false, error: 'Нет подключения к базе данных' })
          }

          const Games = db.model('Games')
          const existingGame = await Games.findById(id)

          if (!existingGame) {
            return res.status(404).json({ success: false, error: 'Игра не найдена' })
          }

          if (!canManageGame({ session: req.session, game: existingGame })) {
            return res.status(403).json({
              success: false,
              error: 'Недостаточно прав для удаления игры',
            })
          }

          const existingGameLocation =
            typeof existingGame.location === 'string'
              ? existingGame.location.trim().toLowerCase()
              : null
          if (
            existingGameLocation &&
            existingGameLocation !== String(location).trim().toLowerCase()
          ) {
            return res
              .status(403)
              .json({ success: false, error: 'Игра недоступна для выбранной площадки' })
          }

          const normalizedStatus = String(existingGame.status || '').toLowerCase()
          if (existingGame.stageId) {
            return res.status(409).json({ success: false, error: 'Проведение входит в общий этап. Используйте отмену проведения.' })
          }
          if (normalizedStatus === 'started' || normalizedStatus === 'closed') {
            return res.status(400).json({
              success: false,
              error: 'Удаление доступно только для игр, которые не запущены и не закрыты',
            })
          }
        } catch (error) {
          console.error('Failed to validate game delete', { error, gameId: id, location })
          return res
            .status(500)
            .json({ success: false, error: 'Не удалось проверить возможность удаления игры' })
        }

        return CRUD('Games', req, res)
      }

      if (req.method !== 'PUT') {
        if (req.method === 'POST' && req.body?.data) {
          req.body.data.prestartDescriptionRich = sanitize(
            typeof req.body.data.prestartDescriptionRich === 'string'
              ? req.body.data.prestartDescriptionRich
              : '',
          )
          const participationMode = normalizeParticipationMode(
            req.body.data.participationMode,
          )
          req.body.data.participationMode = participationMode
          if (participationMode === 'player') {
            req.body.data.paymentMode = 'participant'
            req.body.data.maxTeamPlayers = 1
          }
        }
        return CRUD('Games', req, res)
      }

      const {
        query: { id, location },
        body,
      } = req

      if (!location || !id) {
        return res
          .status(400)
          .json({ success: false, error: 'Не указан идентификатор игры или площадки' })
      }

      const updatePayload = body?.data

      if (!updatePayload || typeof updatePayload !== 'object') {
        return res
          .status(400)
          .json({ success: false, error: 'Отсутствуют данные для обновления игры' })
      }

      if (Object.keys(updatePayload).some((key) => key.startsWith('$') || key.includes('.') || ['gameProcessLock', 'registrationLock', 'stageId'].includes(key))) {
        return res.status(400).json({ success: false, error: 'Некорректные поля игры' })
      }
      if (Object.prototype.hasOwnProperty.call(updatePayload, 'tasks') && !Array.isArray(updatePayload.tasks)) {
        return res.status(400).json({ success: false, error: 'Задания должны быть списком' })
      }
      if (Object.prototype.hasOwnProperty.call(updatePayload, 'maxTeams')) {
        try { updatePayload.maxTeams = normalizeMaxTeams(updatePayload.maxTeams) } catch (error) {
          return res.status(400).json({ success: false, error: error.message })
        }
      }

      try {
        const db = await dbConnectGlobal()

        if (!db) {
          return res
            .status(500)
            .json({ success: false, error: 'Нет подключения к базе данных' })
        }

        const Games = db.model('Games')
        const existingGame = await Games.findById(id)

        if (!existingGame) {
          return res.status(404).json({ success: false, error: 'Игра не найдена' })
        }

        const existingGameLocation =
          typeof existingGame.location === 'string'
            ? existingGame.location.trim().toLowerCase()
            : null
        if (existingGameLocation && existingGameLocation !== String(location).trim().toLowerCase()) {
          return res
            .status(403)
            .json({ success: false, error: 'Игра недоступна для выбранной площадки' })
        }

        if (!canManageGame({ session: req.session, game: existingGame })) {
          return res.status(403).json({
            success: false,
            error: 'Недостаточно прав для изменения игры',
          })
        }

        const previousStatus = String(existingGame.status || '').toLowerCase()
        const beforeHistoryState = await fetchGameHistoryState({
          db,
          gameId: String(id),
          game: existingGame?.toObject ? existingGame.toObject() : existingGame,
        })
        const requestedStatus = updatePayload.status ?? existingGame.status
        const requestedStatusNormalized = String(requestedStatus || '').toLowerCase()
        const resolvedStatus =
          requestedStatusNormalized === 'reopen'
            ? hasResultSnapshots(existingGame?.result)
              ? 'finished'
              : 'active'
            : requestedStatus
        const nextStatusNormalized = String(resolvedStatus || '').toLowerCase()
        const isRestoringFinishedGame =
          previousStatus === 'canceled' && nextStatusNormalized === 'finished'

        if (isRestoringFinishedGame) {
          if (!hasResultSnapshots(existingGame.result)) {
            return res.status(409).json({
              success: false,
              error: 'Нельзя восстановить игру в «Завершена»: нет сохранённых снимков результатов проведённой игры.',
            })
          }
          // Восстановление меняет только статус, а не исторические данные игры.
          if (Object.keys(updatePayload).some((key) => key !== 'status')) {
            return res.status(409).json({
              success: false,
              error: 'Восстановление выполняется отдельно от редактирования: передайте только статус игры.',
            })
          }
        }
        if (
          previousStatus === 'canceled' &&
          (nextStatusNormalized === 'closed' ||
            (nextStatusNormalized === 'active' &&
              (hasResultSnapshots(existingGame.result) ||
                hasComputedResult(existingGame.result) || existingGame.dateEndFact)))
        ) {
          return res.status(409).json({
            success: false,
            error: 'Сначала восстановите проведённую игру в «Завершена». Закрытие или перезапуск выполняются отдельным действием.',
          })
        }

        const shouldReset =
          (previousStatus === 'finished' || previousStatus === 'closed') &&
          nextStatusNormalized === 'active'
        const shouldCreateResultSnapshot =
          nextStatusNormalized === 'finished' &&
          previousStatus !== 'finished' &&
          previousStatus !== 'closed' &&
          !isRestoringFinishedGame
        const {
          shouldUpdateParticipationStats,
          shouldUpdateRatings,
        } = resolveParticipationMetricsTransition({
          previousStatus,
          nextStatus: nextStatusNormalized,
        })
        const shouldRebuildResult =
          shouldCreateResultSnapshot ||
          (isRestoringFinishedGame && !hasComputedResult(existingGame.result)) ||
          (nextStatusNormalized === 'closed' && previousStatus !== 'closed')

        const updateData = protectStoryScenarioUpdate({
          updateData: { ...updatePayload, status: resolvedStatus },
        })

        if (Object.prototype.hasOwnProperty.call(updateData, 'taskTheme')) {
          updateData.taskTheme = normalizeTaskTheme(updateData.taskTheme)
        }
        if (Object.prototype.hasOwnProperty.call(updateData, 'individualStart')) {
          updateData.individualStart = Boolean(updateData.individualStart)
          if (existingGame?.type === 'story') {
            const previousIndividualStart = isIndividualGameStart(existingGame)
            if (
              previousStatus !== 'active' &&
              previousIndividualStart !== updateData.individualStart
            ) {
              return res.status(409).json({
                success: false,
                error:
                  'Нельзя изменить режим старта story-квеста после его запуска.',
              })
            }
            updateData.storyConfig = {
              ...(existingGame?.storyConfig?.toObject
                ? existingGame.storyConfig.toObject()
                : existingGame?.storyConfig || {}),
              startMode: updateData.individualStart ? 'individual' : 'common',
            }
          }
        }

        if (Object.prototype.hasOwnProperty.call(updateData, 'recordsVisibility')) {
          updateData.recordsVisibility = ['participants', 'public'].includes(
            updateData.recordsVisibility,
          )
            ? updateData.recordsVisibility
            : 'disabled'
        }
        if (Object.prototype.hasOwnProperty.call(updateData, 'recordsShowNames')) {
          updateData.recordsShowNames = Boolean(updateData.recordsShowNames)
        }
        if (Object.prototype.hasOwnProperty.call(updateData, 'allowJoinAfterStart')) {
          updateData.allowJoinAfterStart = Boolean(updateData.allowJoinAfterStart)
        }

        const effectiveGameForRegistration = {
          ...(existingGame?.toObject ? existingGame.toObject() : existingGame),
          ...updateData,
        }
        if (
          updateData.allowJoinAfterStart &&
          !isIndividualGameStart(effectiveGameForRegistration)
        ) {
          return res.status(400).json({
            success: false,
            error:
              'Присоединение после запуска доступно только при индивидуальном старте.',
          })
        }
        if (!isIndividualGameStart(effectiveGameForRegistration) && !isRestoringFinishedGame) {
          updateData.allowJoinAfterStart = false
        }

        const hasAgentsUpdate = Object.prototype.hasOwnProperty.call(
          updateData,
          'agents',
        )

        if (hasAgentsUpdate) {
          updateData.agents = normalizeAgentsForWrite(updateData.agents)
        }

        const allowedAgentIds = new Set(
          (Array.isArray(updateData.agents)
            ? updateData.agents
            : Array.isArray(existingGame?.agents)
              ? existingGame.agents
              : []
          )
            .map((agent) => normalizeStringId(agent?.userId ?? agent?.id))
            .filter(Boolean),
        )

        if (
          Object.prototype.hasOwnProperty.call(
            updateData,
            'agentNotifications',
          )
        ) {
          updateData.agentNotifications = normalizeAgentNotificationsForWrite(
            updateData.agentNotifications,
          )
        }


        if (
          Object.prototype.hasOwnProperty.call(
            updateData,
            'participationMode',
          )
        ) {
          const previousParticipationMode = normalizeParticipationMode(
            existingGame?.participationMode,
          )
          const nextParticipationMode = normalizeParticipationMode(
            updateData.participationMode,
          )

          if (previousParticipationMode !== nextParticipationMode) {
            const hasRegistrations = await db
              .model('GamesTeams')
              .exists({ gameId: String(id) })
            if (hasRegistrations) {
              return res.status(409).json({
                success: false,
                error:
                  'Нельзя изменить тип участия после регистрации первого участника.',
              })
            }
          }

          updateData.participationMode = nextParticipationMode
          if (nextParticipationMode === 'player') {
            updateData.paymentMode = 'participant'
            updateData.maxTeamPlayers = 1
          }
        }

        if (Object.prototype.hasOwnProperty.call(updateData, 'showResultAudience')) {
          updateData.showResultAudience = normalizeShowResultAudience(updateData.showResultAudience)
        }

        if (Object.prototype.hasOwnProperty.call(updateData, 'showTasksAudience')) {
          updateData.showTasksAudience = normalizeShowTasksAudience(
            updateData.showTasksAudience,
          )
        }

        if (Object.prototype.hasOwnProperty.call(updateData, 'paymentMode')) {
          updateData.paymentMode = normalizePaymentMode(updateData.paymentMode)
        }

        const updatedGameType = updateData.type ?? existingGame.type
        const changesGameTypeWithTechnicalTasks =
          updatedGameType !== existingGame.type && getTechnicalTaskKeys(existingGame).length > 0
        if (Array.isArray(updateData.tasks)) {
          updateData.tasks = normalizeTaskAgentsForWrite(
            normalizeGameTaskTypes(sanitizeTasksRichContent(updateData.tasks), updatedGameType),
            allowedAgentIds,
          )
        } else if (hasAgentsUpdate || changesGameTypeWithTechnicalTasks) {
          const tasks = normalizeTaskAgentsForWrite(
            existingGame?.tasks,
            allowedAgentIds,
          )
          updateData.tasks = changesGameTypeWithTechnicalTasks
            ? normalizeGameTaskTypes(tasks, updatedGameType)
            : tasks
        }

        const hasTaskDistributionUpdate =
          Object.prototype.hasOwnProperty.call(
            updateData,
            'taskDistributionMode',
          ) ||
          Object.prototype.hasOwnProperty.call(
            updateData,
            'taskDistributionTemplate',
          ) ||
          Array.isArray(updateData.tasks)

        if (hasTaskDistributionUpdate) {
          const tasksCount = Array.isArray(updateData.tasks)
            ? updateData.tasks.length
            : Array.isArray(existingGame?.tasks)
              ? existingGame.tasks.length
              : 0
          const taskDistributionMode = normalizeTaskDistributionMode(
            Object.prototype.hasOwnProperty.call(
              updateData,
              'taskDistributionMode',
            )
              ? updateData.taskDistributionMode
              : existingGame?.taskDistributionMode,
          )
          const taskDistributionTemplate =
            taskDistributionMode === 'random'
              ? normalizeStoredTaskDistributionTemplate(
                  Object.prototype.hasOwnProperty.call(
                    updateData,
                    'taskDistributionTemplate',
                  )
                    ? updateData.taskDistributionTemplate
                    : existingGame?.taskDistributionTemplate,
                  tasksCount,
                )
              : []

          if (taskDistributionMode === 'random') {
            const validation = validateTaskDistributionTemplate(
              taskDistributionTemplate,
              tasksCount,
            )

            if (!validation.valid) {
              return res.status(400).json({
                success: false,
                error:
                  validation.messages[0] ||
                  'Некорректный шаблон распределения заданий',
              })
            }
          }

          updateData.taskDistributionMode = taskDistributionMode
          updateData.taskDistributionTemplate = taskDistributionTemplate
        }

        if (Array.isArray(updateData.storyNodes)) {
          updateData.storyNodes = normalizeStoryNodeAgentsForWrite(
            updateData.storyNodes,
            allowedAgentIds,
          )
        } else if (hasAgentsUpdate) {
          updateData.storyNodes = normalizeStoryNodeAgentsForWrite(
            existingGame?.storyNodes,
            allowedAgentIds,
          )
        }

        if (Object.prototype.hasOwnProperty.call(updateData, 'prestartDescriptionRich')) {
          updateData.prestartDescriptionRich = sanitize(
            typeof updateData.prestartDescriptionRich === 'string'
              ? updateData.prestartDescriptionRich
              : '',
          )
        }

        const hasDescriptionContentKeys =
          Object.prototype.hasOwnProperty.call(updateData, 'description') ||
          Object.prototype.hasOwnProperty.call(updateData, 'descriptionRich') ||
          Object.prototype.hasOwnProperty.call(updateData, 'descriptionMedia')
        if (hasDescriptionContentKeys) {
          Object.assign(updateData, sanitizeGameDescriptionContent(updateData))
        }

        const hasPrequelContentKeys =
          Object.prototype.hasOwnProperty.call(updateData, 'prequel') ||
          Object.prototype.hasOwnProperty.call(updateData, 'prequels') ||
          Object.prototype.hasOwnProperty.call(updateData, 'prequelEnabled')

        if (hasPrequelContentKeys) {
          const rawPrequels = Array.isArray(updateData.prequels)
            ? updateData.prequels
            : updateData.prequel
              ? [updateData.prequel]
              : []
          updateData.prequels = sanitizePrequelCollection(rawPrequels)
          updateData.prequel = updateData.prequels[0] || buildDefaultPrequel()
        }

        if (Object.prototype.hasOwnProperty.call(updateData, 'creatorUserId')) {
          const creatorUserId =
            typeof updateData.creatorUserId === 'string'
              ? updateData.creatorUserId.trim()
              : ''

          if (!creatorUserId) {
            updateData.creatorUserId = null
            updateData.creatorTelegramId = null
          } else if (!isObjectIdLike(creatorUserId)) {
            return res.status(400).json({
              success: false,
              error: 'Некорректный идентификатор организатора',
            })
          } else {
            const creatorDoc = await db
              .model('Users')
              .findById(creatorUserId)
              .select({ _id: 1, role: 1, telegramId: 1 })
              .lean()

            if (!creatorDoc) {
              return res.status(400).json({
                success: false,
                error: 'Организатор игры не найден',
              })
            }

            if (!canAssignGameOrganizer(creatorDoc)) {
              return res.status(400).json({
                success: false,
                error:
                  'Организатором игры может быть только администратор или разработчик',
              })
            }

            updateData.creatorUserId = String(creatorDoc._id)
            updateData.creatorTelegramId = normalizeTelegramId(
              creatorDoc.telegramId,
            )
          }
        }

        const existingGameData = existingGame.toObject()
        const candidateGame = { ...existingGameData, ...updateData }
        if (['finished', 'closed'].includes(previousStatus) && !shouldReset &&
          changesTechnicalTaskTypes(existingGameData, candidateGame)) {
          return res.status(409).json({
            success: false,
            error: 'После завершения игры нельзя менять тип задания.',
          })
        }
        const classicErrors = validateClassicVariants(candidateGame)
        if (classicErrors.length) return res.status(400).json({ success: false, error: classicErrors.join(' ') })
        const hasGameCodesUpdate = Object.prototype.hasOwnProperty.call(updateData, 'gameCodes')
        const gameCodesErrors = getGameCodesValidationErrors(candidateGame)
        if (gameCodesErrors.length) {
          return res.status(400).json({ success: false, error: gameCodesErrors.join(' ') })
        }
        if (hasGameCodesUpdate) {
          updateData.gameCodes = normalizeGameCodes(updateData.gameCodes)
          if (['started', 'finished', 'closed'].includes(previousStatus) &&
            JSON.stringify(updateData.gameCodes) !== JSON.stringify(normalizeGameCodes(existingGameData.gameCodes))) {
            return res.status(409).json({
              success: false,
              error: 'После запуска игры нельзя менять бонусные и штрафные коды на всю игру.',
            })
          }
        }
        if (['started', 'finished', 'closed'].includes(existingGame.status) && (hasClassicVariants(existingGame) || hasClassicVariants({ ...existingGame.toObject(), ...updateData }) || hasCustomTaskTiming(existingGame) || hasCustomTaskTiming({ ...existingGame.toObject(), ...updateData })) && !shouldReset) {
          const fields = ['classicItems', 'classicTriggers', 'type', 'taskDuration', 'breakDuration', 'cluesDuration', 'clueIntervals', 'taskDistributionMode']
          const before = normalizeGameForCabinet(existingGame.toObject())
          const after = normalizeGameForCabinet(new Games({ ...existingGame.toObject(), ...updateData }).toObject())
          // Отмена этапа и редактирование содержимого не меняют специальные правила live-игры.
          const withoutCancellation = (value) => JSON.stringify(value, (key, entry) => key === 'canceled' ? undefined : entry)
          const changed = fields.some((key) => Object.prototype.hasOwnProperty.call(updateData, key) && withoutCancellation(after[key]) !== withoutCancellation(before[key])) ||
            (Array.isArray(updateData.tasks) && (previousStatus === 'started'
              ? withoutCancellation(getTaskRules(after.tasks)) !== withoutCancellation(getTaskRules(before.tasks))
              : withoutCancellation(after.tasks) !== withoutCancellation(before.tasks)))
          if (changed) return res.status(409).json({ success: false, error: 'После запуска нельзя менять состав заданий и правила вариантов, предметов, триггеров или индивидуального времени. Если вы меняете код, проверьте, связан ли он с этими правилами.' })
        }
        if (shouldReset) {
          const GamesTeams = db.model('GamesTeams')
          const existingGameTeams = await GamesTeams.find({ gameId: id })
            .select({ _id: 1, prequelProgress: 1, prequelProgresses: 1 })
            .lean()
          const {
            hasResolvedPrequel,
            prequelResetMode,
            clearPrequelProgress,
          } = resolvePrequelResetMode({
            updatePayload,
            gameTeams: existingGameTeams,
          })

          updateData.dateStartFact = null
          updateData.dateEndFact = null
          updateData.result = null
          updateData._prequelResetMeta = {
            hasResolvedPrequel,
            prequelResetMode,
            clearPrequelProgress,
          }
        }

        if (shouldCreateResultSnapshot) {
          const snapshots = await buildGameResultSnapshots({ db, gameId: id })
          updateData.result = {
            teams: snapshots.teams,
            gameTeams: snapshots.gameTeams,
            teamsUsers: snapshots.teamsUsers,
            teamsPlaces: {},
            computed: null,
            text: '',
          }
        }

        const prequelResetMeta = updateData._prequelResetMeta || null
        if (Object.prototype.hasOwnProperty.call(updateData, '_prequelResetMeta')) {
          delete updateData._prequelResetMeta
        }

        if (previousStatus === 'closed') {
          const closedGameViolation = resolveClosedGameUpdateViolation({
            updateData,
            existingGame,
          })
          if (closedGameViolation) {
            return res.status(409).json({
              success: false,
              error: `Игра закрыта: ${closedGameViolation} изменять нельзя. Закрытая игра считается завершённой — её задания и игровые настройки не должны меняться, чтобы не искажать результаты.`,
            })
          }
        }

        if (existingGame.stageId) {
          const previous = existingGame.toObject({ flattenMaps: true })
          const candidate = Games.hydrate(previous)
          candidate.set(updateData)
          const next = candidate.toObject({ flattenMaps: true })
          if (stageRuleFields.some((field) => !equalGameStageRule(field, previous[field], next[field]))) {
            return res.status(409).json({ success: false, error: 'У проведений одного этапа должны совпадать задания, правила, город и сезон.' })
          }
        }

        const checksGameCodeConflicts = hasGameCodesUpdate || Array.isArray(updateData.tasks) ||
          updateData.classicTriggers !== undefined || updateData.type !== undefined
        const updateGame = (lockFilter) => Games.findOneAndUpdate({
          _id: id,
          status: existingGame.status,
          stageId: existingGame.stageId ?? null,
          ...(checksGameCodeConflicts ? { updatedAt: existingGame.updatedAt ?? null } : {}),
          ...lockFilter,
        }, updateData, {
          returnDocument: 'after',
          runValidators: true,
        }).select({ registrationLock: 0, gameProcessLock: 0 })
        let updatedGame
        if (Array.isArray(updateData.tasks) && ['active', 'started'].includes(previousStatus)) {
          updatedGame = await withGameRegistrationLock(
            { db, gameId: id, stageId: existingGame.stageId ?? null },
            (_registeredGame, registrationToken) => withGameTeamsLocked({ db, gameId: id }, async ({ game, teams, assertHeld }) => {
              if (game.status === 'started') {
                const currentTasks = game.tasks || []
                const nextTasks = updateData.tasks ?? currentTasks
                if (movesStartedGameTask(currentTasks, nextTasks, teams)) {
                  throw Object.assign(new Error('Нельзя перемещать или удалять задание, которое начала хотя бы одна команда.'), { statusCode: 409 })
                }
                const startedTaskIds = new Set(getStartedGameTaskIds(currentTasks, teams))
                if (changesTechnicalTaskTypes(game, { type: updatedGameType, tasks: nextTasks }, startedTaskIds)) {
                  throw Object.assign(new Error('Нельзя менять тип задания, которое начала хотя бы одна команда.'), { statusCode: 409 })
                }
                if (currentTasks.length !== nextTasks.length && teams.some((team) => team.taskSequence?.length)) {
                  throw Object.assign(new Error('Нельзя менять количество заданий во время игры с распределёнными маршрутами команд.'), { statusCode: 409 })
                }
              }

              await assertHeld()
              return updateGame({
                'registrationLock.token': registrationToken,
                'gameProcessLock.token': game.gameProcessLock.token,
                'gameProcessLock.expiresAt': { $gt: new Date() },
              })
            }),
          )
        } else {
          updatedGame = await updateGame({ registrationLock: null })
        }

        if (!updatedGame) {
          return res.status(409).json({ success: false, error: 'Данные игры обновляются. Повторите попытку.' })
        }

        if (shouldReset) {
          const GamesTeams = db.model('GamesTeams')
          const clearTimeAddings =
            updatePayload.clearTimeAddingsOnReset !== false
          const clearPrequelProgress =
            prequelResetMeta?.clearPrequelProgress !== false
          const resetResult = await GamesTeams.updateMany(
            { gameId: id },
            {
              $set: buildResetPayload({
                clearTimeAddings,
                clearPrequelProgress,
              }),
              ...(!clearTimeAddings ? { $pull: { timeAddings: { source: 'game_code' } } } : {}),
            },
          )
          console.info('[game-restart] reset team progress', {
            gameId: String(id),
            matchedCount: resetResult?.matchedCount,
            modifiedCount: resetResult?.modifiedCount,
            clearTimeAddings,
            clearPrequelProgress,
          })
          const deletedMessagesCount = await deleteGameTeamMessagesForGame({
            db,
            gameId: id,
          })
          console.info('[game-restart] deleted team messages', {
            gameId: String(id),
            deletedCount: deletedMessagesCount,
          })
        }

        if (shouldRebuildResult) {
          try {
            const gameForMetrics = updatedGame?.toObject ? updatedGame.toObject() : updatedGame
            const built = await buildGameResultComputed({ game: gameForMetrics })
            const nextResult = {
              ...(gameForMetrics.result && typeof gameForMetrics.result === 'object'
                ? gameForMetrics.result
                : {}),
              teamsPlaces: built.teamsPlaces,
              computed: built.computed,
            }

            updatedGame = await Games.findByIdAndUpdate(
              id,
              { result: nextResult },
              { returnDocument: 'after', runValidators: true },
            )

          } catch (metricsError) {
            console.error('Failed to rebuild game result on status change', metricsError)
          }
        }

        if (shouldUpdateParticipationStats || shouldUpdateRatings) {
          try {
            const finalGameForMetrics = updatedGame?.toObject
              ? updatedGame.toObject()
              : updatedGame

            if (shouldUpdateParticipationStats) {
              await updateParticipantsClosedStats({
                db,
                game: finalGameForMetrics,
              })
            }
            if (shouldUpdateRatings) {
              await updateParticipantsRatings({
                db,
                game: finalGameForMetrics,
                updateAllEntities: true,
              })
            }
          } catch (metricsError) {
            console.error(
              'Failed to update participants metrics on status change',
              metricsError,
            )
          }
        }

        const finalUpdatedGame =
          updatedGame?.toObject ? updatedGame.toObject() : updatedGame
        const afterHistoryState = await fetchGameHistoryState({
          db,
          gameId: String(id),
          game: finalUpdatedGame,
        })
        const historyActionType =
          previousStatus !== nextStatusNormalized
            ? 'game_status_changed'
            : 'game_updated'

        await recordGameHistoryEntry({
          db,
          gameId: String(id),
          location,
          actionType: historyActionType,
          entityScope: 'game',
          actor: buildHistoryActorFromSession(req.session),
          beforeState: beforeHistoryState,
          afterState: afterHistoryState,
          snapshot: buildGameHistorySnapshot(afterHistoryState),
          context:
            previousStatus !== nextStatusNormalized
              ? {
                  summary: `Статус игры изменён: ${previousStatus || 'unknown'} -> ${nextStatusNormalized || 'unknown'}`,
                  ...(shouldReset
                    ? {
                        prequelResetMode:
                          prequelResetMeta?.prequelResetMode || 'clear',
                      }
                    : {}),
                }
              : {
                  summary: 'Параметры игры обновлены',
                },
        })

        return res.status(200).json({ success: true, data: updatedGame })
      } catch (error) {
        if (error?.statusCode === 409 || error?.registrationStatus === 409) {
          return res.status(409).json({ success: false, error: error.message })
        }
        console.error('Failed to update game', {
          error,
          gameId: id,
          location,
          updateKeys: Object.keys(updatePayload || {}),
          hasTasks: Array.isArray(updatePayload?.tasks),
          tasksCount: Array.isArray(updatePayload?.tasks)
            ? updatePayload.tasks.length
            : 0,
          hasDescriptionRich:
            typeof updatePayload?.descriptionRich === 'string' &&
            updatePayload.descriptionRich.trim().length > 0,
        })

        const errorName = typeof error?.name === 'string' ? error.name : ''
        const errorMessage =
          typeof error?.message === 'string' && error.message.trim()
            ? error.message.trim()
            : 'Не удалось обновить игру'
        const isValidationError =
          errorName === 'ValidationError' ||
          errorName === 'CastError' ||
          errorName === 'StrictModeError'

        if (isValidationError) {
          return res.status(400).json({
            success: false,
            error: errorMessage,
          })
        }

        const isDevEnv = process.env.NODE_ENV !== 'production'
        return res.status(500).json({
          success: false,
          error: isDevEnv ? `Не удалось обновить игру: ${errorMessage}` : 'Не удалось обновить игру',
        })
      }
    },
  })

export async function GET(request, { params }) {
  return execute(request, params)
}
export async function POST(request, { params }) {
  return execute(request, params)
}
export async function PUT(request, { params }) {
  return execute(request, params)
}
export async function PATCH(request, { params }) {
  return execute(request, params)
}
export async function DELETE(request, { params }) {
  return execute(request, params)
}
import { validateClassicVariants, hasClassicVariants } from '@helpers/classicVariants'
import normalizeGameForCabinet from '@helpers/normalizeGameForCabinet'
