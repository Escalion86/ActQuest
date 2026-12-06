'use client'

import { getData } from '@helpers/CRUD'
// import { getSession } from 'next-auth/react'
import Link from 'next/link'
import { use, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { useSession } from 'next-auth/react'
import getSecondsBetween from '@helpers/getSecondsBetween'
import { getTaskDurationSeconds, getTimedCluesCountForTask } from '@helpers/taskTiming'
// import Image from 'next/image'
import cn from 'classnames'
import { PASTEL_COLORS } from '@helpers/constants'
import { normalizeTeamCarSkin } from '@helpers/teamCarSkins'
import { normalizeClassicCode } from '@helpers/classicGameRules'
import { getAllComputedResultTeams } from '@helpers/gameResultComputed'
import ClassicCar from '@components/cars/ClassicCar'
import SportCar from '@components/cars/SportCar'
import SuvCar from '@components/cars/SuvCar'
import VanCar from '@components/cars/VanCar'
import RichTaskContentView from '@components/game/RichTaskContentView'
import PropTypes from 'prop-types'

const CYBER_CAR_COLORS = [
  '#68e8ff',
  '#ff7fe6',
  '#7dffb8',
  '#ffd166',
  '#9aa8ff',
  '#ff8f8f',
  '#81fff0',
  '#c9ff6f',
  '#ffb3ff',
  '#9fffd7',
]

const Car = ({
  name,
  color = '#000000',
  rowHeight,
  isDarkTheme = false,
  skin = 'classic',
}) => {
  const resolvedSkin = normalizeTeamCarSkin(skin)

  if (resolvedSkin === 'classic') {
    return (
      <ClassicCar
        name={name}
        color={color}
        rowHeight={rowHeight}
        isDarkTheme={isDarkTheme}
      />
    )
  }
  if (resolvedSkin === 'sport') {
    return (
      <SportCar
        name={name}
        color={color}
        rowHeight={rowHeight}
        isDarkTheme={isDarkTheme}
      />
    )
  }

  if (resolvedSkin === 'suv') {
    return (
      <SuvCar
        name={name}
        color={color}
        rowHeight={rowHeight}
        isDarkTheme={isDarkTheme}
      />
    )
  }

  return (
    <VanCar
      name={name}
      color={color}
      rowHeight={rowHeight}
      isDarkTheme={isDarkTheme}
    />
  )
}

const YellowCupIcon = () => (
  <svg
    className="h-3.5 w-3.5 text-amber-400 dark:text-amber-300"
    viewBox="0 0 20 20"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M6 2.75A.75.75 0 016.75 2h6.5a.75.75 0 01.75.75V5h1.25A1.75 1.75 0 0117 6.75v.9a3.35 3.35 0 01-2.75 3.3A5.26 5.26 0 0111 13.78v1.47h2.1a.75.75 0 010 1.5H6.9a.75.75 0 010-1.5H9v-1.47a5.26 5.26 0 01-3.25-2.83A3.35 3.35 0 013 7.65v-.9A1.75 1.75 0 014.75 5H6V2.75zM6 6.5H4.75a.25.25 0 00-.25.25v.9c0 .9.62 1.66 1.45 1.88A5.18 5.18 0 016 8.75V6.5zm8 0v2.25c0 .27-.02.53-.07.78.83-.22 1.45-.98 1.45-1.88v-.9a.25.25 0 00-.25-.25H14z" />
  </svg>
)

const toHHMMSS = (sec, noHours = false) => {
  const tempSec = Math.abs(sec)
  var sec_num = parseInt(tempSec, 10) // don't forget the second param
  var hours = Math.floor(sec_num / 3600)
  var minutes = Math.floor((sec_num - hours * 3600) / 60)
  var seconds = sec_num - hours * 3600 - minutes * 60

  if (hours < 10) {
    hours = '0' + hours
  }
  if (minutes < 10) {
    minutes = '0' + minutes
  }
  if (seconds < 10) {
    seconds = '0' + seconds
  }
  return (
    (sec < 0 ? '-' : '') +
    (noHours && hours === '00' ? '' : hours + ':') +
    minutes +
    ':' +
    seconds
  )
}

const isCaptainForceClueAdding = (item) => {
  const source = typeof item?.source === 'string' ? item.source.trim() : ''
  const name = typeof item?.name === 'string' ? item.name.trim() : ''
  return (
    source === 'captain_force_clue' ||
    (source !== 'game_code' && name.startsWith('Досрочная подсказка'))
  )
}

const hasTimeAddingTaskBinding = (item) => {
  const hasTaskId = typeof item?.taskId === 'string' && item.taskId.trim()
  const hasTaskIndex = Number.isInteger(Number(item?.taskIndex))
  return Boolean(hasTaskId || hasTaskIndex)
}

const normalizeTimeAddingScope = (item) => {
  const scope = typeof item?.scope === 'string' ? item.scope.trim() : ''
  if (isCaptainForceClueAdding(item) && hasTimeAddingTaskBinding(item)) {
    return 'task_elapsed'
  }
  if (scope === 'task_elapsed') return 'task_elapsed'
  if (scope === 'total_adjustment') return 'total_adjustment'
  return 'total_adjustment'
}

const getResultAdjustmentDescription = (item, seconds) => {
  const name = typeof item?.name === 'string' ? item.name.trim() : ''
  if (item?.source === 'game_code') {
    const label = seconds < 0 ? 'Бонусный код на всю игру' : 'Штрафной код на всю игру'
    return name ? `${label} · ${name}` : label
  }
  return name ? `Орг. корректировка: ${name}` : 'Орг. корректировка'
}

const normalizeId = (value) => {
  if (value === null || value === undefined) {
    return ''
  }

  if (typeof value === 'string') {
    return value
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value)
  }

  if (typeof value.toString === 'function') {
    const stringValue = value.toString()
    return stringValue && stringValue !== '[object Object]' ? stringValue : ''
  }

  return ''
}

const normalizeRole = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()

const formatPrequelValue = (value, gameType) => {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return '—'
  if (gameType === 'photo') {
    return `${numeric} б.`
  }
  return toHHMMSS(Math.abs(numeric), true)
}

const getPrequelStoryEffectLabel = (effect) => {
  if (!effect || typeof effect !== 'object') {
    return 'Story-эффект'
  }

  if (typeof effect.label === 'string' && effect.label.trim()) {
    return effect.label.trim()
  }

  if (effect.type === 'grant_item') {
    return effect.itemId ? `Предмет: ${effect.itemId}` : 'Выдан предмет'
  }
  if (effect.type === 'unlock_node') {
    return effect.nodeId ? `Нода: ${effect.nodeId}` : 'Открыта нода'
  }
  if (effect.type === 'set_flag') {
    return effect.flagKey ? `Флаг: ${effect.flagKey}` : 'Установлен флаг'
  }
  if (effect.type === 'score_modifier') {
    const delta = Number(effect.value) || 0
    return `Story score ${delta >= 0 ? '+' : ''}${delta}`
  }

  return effect.type || 'Story-эффект'
}

const Time = ({ start, seconds, duration, forceFinish = false }) => {
  const [time, setTime] = useState(0)
  const [interval, setIntervalState] = useState(null)

  useEffect(() => {
    if (forceFinish) {
      if (interval) {
        clearInterval(interval)
        setIntervalState(null)
      }
      setTime(seconds)
      return
    }

    if (start) {
      const safeDuration = Number(duration) > 0 ? Number(duration) : 0.01
      setIntervalState(
        setInterval(() => {
          setTime((state) => state + seconds / (safeDuration * 10))
        }, 100),
      )
    } else {
      clearInterval(interval)
      setIntervalState(null)
      setTime(0)
    }
  }, [start, seconds, duration, forceFinish])

  useEffect(() => {
    if (interval && time >= seconds) {
      setTime(seconds)
      clearInterval(interval)
      setIntervalState(null)
    }
  }, [time, seconds, interval])

  return <div>{toHHMMSS(time)}</div>
}

const TimeResult = ({
  variantTitle = '',
  itemEffects = [],
  start,
  delay,
  timeResult,
  color,
  penalty,
  bonus,
  addings, // Не используется
  adjustments,
  rowHeight,
  isBonusTask,
  isGapFromPrevious = false,
  forceFinish = false,
  adjustmentKey,
  activeAdjustmentKey,
  setActiveAdjustmentKey,
  showBestCup = false,
  openTooltipUpward = false,
  ...props
}) => {
  const tooltipContainerRef = useRef(null)
  const isTooltipOpen =
    Boolean(adjustmentKey) && activeAdjustmentKey === adjustmentKey
  const penaltySeconds = Number.isFinite(Number(penalty))
    ? Math.max(0, Number(penalty))
    : 0
  const bonusSeconds = Number.isFinite(Number(bonus))
    ? Math.max(0, Number(bonus))
    : 0
  const hasAdjustmentsData =
    Array.isArray(adjustments) && adjustments.length > 0
  const hasAnyAdjustment =
    hasAdjustmentsData || penaltySeconds > 0 || bonusSeconds > 0 || itemEffects.length > 0

  useEffect(() => {
    if (!isTooltipOpen) {
      return undefined
    }

    const handleOutsideClick = (event) => {
      if (
        tooltipContainerRef.current &&
        !tooltipContainerRef.current.contains(event.target)
      ) {
        setActiveAdjustmentKey(null)
      }
    }

    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('touchstart', handleOutsideClick)

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('touchstart', handleOutsideClick)
    }
  }, [isTooltipOpen, setActiveAdjustmentKey])

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{
        opacity: forceFinish ? 1 : start ? [0, 0, 1, 1] : 0,
      }}
      transition={{
        // type: 'just',
        ease: 'linear',
        // type: 'spring',
        // stiffness: 1,
        // duration: start ? duration : 0,
        delay: forceFinish ? 0 : start ? delay : 0,
      }}
      className={cn(
        'flex flex-col font-bold w-[120px] items-center justify-center',
        isBonusTask
          ? 'text-gray-800 dark:text-slate-300'
          : color === 'red'
            ? 'text-red-600 dark:text-rose-300'
            : color === 'blue'
              ? 'text-blue-700 dark:text-cyan-300'
              : color === 'green'
                ? 'text-green-800 dark:text-emerald-300'
                : 'text-slate-800 dark:text-slate-200',
      )}
      style={{
        height: rowHeight,
        minHeight: rowHeight,
      }}
      {...props}
    >
      <div className="relative inline-flex items-center justify-center">
        {showBestCup ? (
          <span className="absolute mr-1 pointer-events-none right-full">
            <YellowCupIcon />
          </span>
        ) : null}
        <span>{isBonusTask ? '---' : toHHMMSS(timeResult)}</span>
      </div>
      {variantTitle ? <span className="max-w-full truncate px-1 text-[10px] font-normal" title={variantTitle}>{variantTitle}</span> : null}
      {hasAnyAdjustment && (
        <div
          ref={tooltipContainerRef}
          className="relative flex -mb-[8px] mt-0.5 text-xs font-normal"
        >
          {isGapFromPrevious ? (
            <div className="inline-flex items-center gap-x-1 rounded-md border border-rose-300/65 bg-rose-50/85 px-1.5 py-0.5 text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/12 dark:text-rose-200">
              <span className="font-mono">
                +{toHHMMSS(penaltySeconds, true)}
              </span>
            </div>
          ) : (
            <>
              <button
                type="button"
                className="inline-flex cursor-pointer items-center gap-x-2 rounded-md border border-slate-300/70 bg-white/75 px-1.5 py-0.5 transition hover:bg-white dark:border-cyan-500/30 dark:bg-[#0a1730]/70 dark:hover:bg-[#0f1f3f]"
                onClick={(event) => {
                  event.stopPropagation()
                  if (isTooltipOpen) {
                    setActiveAdjustmentKey(null)
                    return
                  }
                  setActiveAdjustmentKey(adjustmentKey || null)
                }}
                title="Показать бонусы, штрафы и предметы"
              >
                {itemEffects.length > 0 && <span>Предметы</span>}
                {penaltySeconds > 0 && (
                  <span className="text-red-600 dark:text-rose-300">
                    {toHHMMSS(penaltySeconds, true)}
                  </span>
                )}
                {bonusSeconds > 0 && (
                  <span className="text-green-800 dark:text-emerald-300">
                    {toHHMMSS(bonusSeconds, true)}
                  </span>
                )}
              </button>
              {isTooltipOpen && (
                <div
                  className={cn(
                    'absolute left-1/2 z-30 w-56 -translate-x-1/2 rounded-lg border border-cyan-300/60 bg-white/95 p-2 text-left text-[11px] text-slate-700 shadow-lg dark:border-cyan-500/35 dark:bg-[#07122a]/96 dark:text-slate-200',
                    openTooltipUpward
                      ? 'bottom-full mb-1.5'
                      : 'top-full mt-1.5',
                  )}
                >
                  <p className="mb-1 font-semibold text-slate-800 dark:text-slate-100">
                    Бонусы, штрафы и предметы
                  </p>
                  {hasAdjustmentsData ? (
                    <ul className="space-y-1">
                      {adjustments.map((item, index) => {
                        const secondsValue = Number(item?.seconds)
                        const type =
                          item?.type === 'bonus' ? 'bonus' : 'penalty'
                        const display =
                          item?.display ||
                          toHHMMSS(Math.abs(secondsValue), true)
                        const description =
                          item?.description || item?.name || 'Корректировка'
                        return (
                          <li
                            key={`${type}-${index}-${description}`}
                            className="flex items-start gap-1.5"
                          >
                            <span
                              className={cn(
                                'mt-0.5 inline-flex h-1.5 w-1.5 rounded-full',
                                type === 'bonus'
                                  ? 'bg-emerald-500'
                                  : 'bg-rose-500',
                              )}
                            />
                            <span>
                              <span
                                className={cn(
                                  'font-mono',
                                  type === 'bonus'
                                    ? 'text-emerald-700 dark:text-emerald-300'
                                    : 'text-rose-700 dark:text-rose-300',
                                )}
                              >
                                {display}
                              </span>{' '}
                              <span>{description}</span>
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  ) : (
                    <div className="space-y-1">
                      {penaltySeconds > 0 && (
                        <p className="text-rose-700 dark:text-rose-300">
                          Штрафы: {toHHMMSS(penaltySeconds, true)}
                        </p>
                      )}
                      {bonusSeconds > 0 && (
                        <p className="text-emerald-700 dark:text-emerald-300">
                          Бонусы: {toHHMMSS(bonusSeconds, true)}
                        </p>
                      )}
                    </div>
                  )}
                  {itemEffects.length > 0 && <ul className="mt-2 space-y-1 border-t border-slate-200 pt-2 dark:border-slate-700">{itemEffects.map((effect) => <li key={effect.key}><span className="font-semibold">{effect.title}</span>: {effect.description}</li>)}</ul>}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </motion.div>
  )
}

const storyResultStatusLabels = {
  not_started: 'Не начат',
  in_progress: 'Не завершён',
  completed: 'Пройден',
  failed: 'Провален',
}

const storyEndingTypeLabels = {
  success: 'Успешная концовка',
  failed: 'Провал',
  neutral: 'Нейтральная концовка',
  secret: 'Секретная концовка',
}

const StoryGameBlock = ({ game }) => {
  const computed = game?.result?.computed || {}
  const isInvestigation =
    computed?.summary?.experienceMode === 'investigation'
  const teams = [
    ...(Array.isArray(computed?.teams) ? computed.teams : []),
    ...(Array.isArray(computed?.outOfCompetitionTeams)
      ? computed.outOfCompetitionTeams
      : []),
  ]

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-20 text-slate-950 dark:bg-[#050b17] dark:text-white sm:px-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="rounded-3xl border border-violet-300 bg-white p-6 shadow-xl dark:border-violet-500/30 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-600 dark:text-violet-300">
            Результаты story-квеста
          </p>
          <h1 className="mt-2 text-3xl font-bold">{game?.name || 'Story-квест'}</h1>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
            {isInvestigation
              ? 'Команды расследуют дело независимо. Итог определяется предъявленным обвинением, найденными доказательствами и концовкой.'
              : 'Команды проходят сюжет независимо, поэтому места не присваиваются. Итог определяется достигнутой концовкой и набранными баллами.'}
          </p>
        </header>

        {teams.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2">
            {teams.map((team) => (
              <article
                key={team.teamId}
                className="rounded-3xl border border-slate-200 bg-white p-5 shadow-lg dark:border-slate-700 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-semibold">{team.teamName}</h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      {storyResultStatusLabels[team.status] || team.status || '—'}
                      {team.outOfCompetition ? ' · вне зачёта' : ''}
                    </p>
                  </div>
                  <span className="rounded-full border border-cyan-300 bg-cyan-50 px-3 py-1 text-sm font-semibold text-cyan-800 dark:border-cyan-500/40 dark:bg-cyan-500/10 dark:text-cyan-100">
                    {team.score} баллов
                  </span>
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
                    <dt className="text-slate-500 dark:text-slate-400">Локаций</dt>
                    <dd className="mt-1 font-semibold">{team.completedNodesCount}</dd>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
                    <dt className="text-slate-500 dark:text-slate-400">Время</dt>
                    <dd className="mt-1 font-semibold">
                      {team.durationDisplay || '—'}
                    </dd>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
                    <dt className="text-slate-500 dark:text-slate-400">Подсказок</dt>
                    <dd className="mt-1 font-semibold">{team.usedCluesCount}</dd>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
                    <dt className="text-slate-500 dark:text-slate-400">Предметов</dt>
                    <dd className="mt-1 font-semibold">{team.activeItemsCount}</dd>
                  </div>
                </dl>

                {team.investigation ? (
                  <div className="mt-4 rounded-2xl border border-cyan-200 bg-cyan-50/70 p-4 text-sm dark:border-cyan-500/30 dark:bg-cyan-500/10">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">
                          Игровое время
                        </p>
                        <p className="font-semibold">
                          {team.investigation.elapsedMinutes} мин.
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">
                          Найдено улик
                        </p>
                        <p className="font-semibold">
                          {team.investigation.discoveredEvidenceCount}
                        </p>
                      </div>
                    </div>
                    {team.investigation.accusation ? (
                      <div className="mt-3 border-t border-cyan-200 pt-3 dark:border-cyan-500/30">
                        <p className="font-semibold">Версия команды</p>
                        <p className="mt-1">
                          {team.investigation.accusation.culpritTitle ||
                            team.investigation.accusation.culpritId}
                          {' · '}
                          {team.investigation.accusation.motiveTitle ||
                            team.investigation.accusation.motiveId}
                        </p>
                        {Array.isArray(team.investigation.selectedEvidence) &&
                        team.investigation.selectedEvidence.length > 0 ? (
                          <ul className="mt-2 list-disc space-y-1 pl-5">
                            {team.investigation.selectedEvidence.map((item) => (
                              <li key={item.id}>{item.title || item.id}</li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {team.ending ? (
                  <div className="mt-4 rounded-2xl border border-violet-300 bg-violet-50 p-4 dark:border-violet-500/30 dark:bg-violet-500/10">
                    <p className="text-xs font-semibold uppercase text-violet-600 dark:text-violet-300">
                      {storyEndingTypeLabels[team.ending.type] || 'Концовка'}
                    </p>
                    <h3 className="mt-1 font-semibold">{team.ending.title}</h3>
                    {team.ending.descriptionRich ? (
                      <RichTaskContentView
                        html={team.ending.descriptionRich}
                        text=""
                        className="mt-2 text-sm leading-relaxed"
                        textClassName="mt-2 text-sm leading-relaxed"
                        directory={`games/story/result/${team.teamId}/ending`}
                      />
                    ) : null}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
            В сохранённом результате нет команд.
          </div>
        )}
      </div>
    </main>
  )
}

StoryGameBlock.propTypes = {
  game: PropTypes.shape({
    name: PropTypes.string,
    result: PropTypes.shape({
      computed: PropTypes.object,
    }),
  }).isRequired,
}

const GameBlock = ({ game, isDarkTheme }) => {
  if (!game) return null
  const { data: session } = useSession()
  const [start, setStart] = useState(false)
  const [duration, setDuration] = useState(40) //totalSeconds / 100
  const [isForceFinished, setIsForceFinished] = useState(false)
  const [sortMode, setSortMode] = useState('result')
  const [activeAdjustmentKey, setActiveAdjustmentKey] = useState(null)
  const [isTableDragging, setIsTableDragging] = useState(false)
  const [tableWrapperWidth, setTableWrapperWidth] = useState(null)
  const tableScrollRef = useRef(null)
  const tableInnerRef = useRef(null)
  const tableDragStateRef = useRef({
    isActive: false,
    startX: 0,
    scrollLeft: 0,
  })

  const { result, tasks } = game
  if (!result) return <div>Результаты игры не сформированы</div>

  const gameTeams = Array.isArray(result?.gameTeams) ? result.gameTeams : []
  const teamsUsers = Array.isArray(result?.teamsUsers) ? result.teamsUsers : []
  const teams = Array.isArray(result?.teams) ? result.teams : []
  const computed =
    result?.computed && typeof result.computed === 'object'
      ? result.computed
      : null
  const computedTeams = getAllComputedResultTeams(computed)
  const computedByTeamId = new Map(
    computedTeams.map((teamResult) => [
      normalizeId(teamResult?.teamId),
      teamResult,
    ]),
  )
  const sessionIdentityIds = useMemo(() => {
    const sessionUser = session?.user ?? {}
    const identities = [
      sessionUser?.globalUserId,
      sessionUser?.userId,
      sessionUser?._id,
      sessionUser?.id,
      sessionUser?.telegramId,
    ]
      .map((value) => normalizeId(value))
      .filter(Boolean)
    return new Set(identities)
  }, [session?.user])
  const isElevatedManager = useMemo(() => {
    const role = normalizeRole(session?.user?.role)
    return role === 'dev' || role === 'admin'
  }, [session?.user?.role])
  const isGameModerator = useMemo(() => {
    if (normalizeRole(session?.user?.role) !== 'moder') {
      return false
    }
    const moderators = Array.isArray(game?.moderators) ? game.moderators : []
    if (moderators.length === 0 || sessionIdentityIds.size === 0) {
      return false
    }

    const moderatorIdSet = new Set(
      moderators
        .map((item) =>
          normalizeId(item?.userId ?? item?._id ?? item?.id ?? item),
        )
        .filter(Boolean),
    )

    for (const identity of sessionIdentityIds) {
      if (moderatorIdSet.has(identity)) {
        return true
      }
    }

    return false
  }, [game?.moderators, session?.user?.role, sessionIdentityIds])
  const canManageOutOfCompetitionVisibility =
    isElevatedManager || isGameModerator
  const userParticipationTeamIds = useMemo(() => {
    const sessionUser = session?.user ?? {}
    const sessionUserId = normalizeId(
      sessionUser?.globalUserId ??
        sessionUser?.userId ??
        sessionUser?._id ??
        null,
    )
    const sessionTelegramId = normalizeId(sessionUser?.id)

    if (!sessionUserId && !sessionTelegramId) {
      return new Set()
    }

    return new Set(
      teamsUsers
        .filter((membership) => {
          const membershipUserId = normalizeId(membership?.userId)
          const membershipTelegramId = normalizeId(membership?.userTelegramId)

          if (sessionUserId && membershipUserId === sessionUserId) {
            return true
          }

          if (sessionTelegramId && membershipTelegramId === sessionTelegramId) {
            return true
          }

          return false
        })
        .map((membership) => normalizeId(membership?.teamId))
        .filter(Boolean),
    )
  }, [session?.user, teamsUsers])
  const teamById = new Map(
    teams.map((team) => [normalizeId(team?._id ?? team?.id), team]),
  )

  const gameTeamsWithTeamsBase = gameTeams.map((gameTeam, index) => {
    const teamId = normalizeId(gameTeam?.teamId)
    return {
      ...gameTeam,
      registrationOrder: index,
      teamId,
      outOfCompetition: Boolean(gameTeam?.outOfCompetition),
      team: teamById.get(teamId),
      computedTeam: computedByTeamId.get(teamId) || null,
    }
  })
  const hasOutOfCompetitionTeams = useMemo(
    () =>
      gameTeamsWithTeamsBase.some((item) => Boolean(item?.outOfCompetition)),
    [gameTeamsWithTeamsBase],
  )
  const [showOutOfCompetitionTeams, setShowOutOfCompetitionTeams] =
    useState(true)

  useEffect(() => {
    setShowOutOfCompetitionTeams(true)
  }, [game?._id])

  const gameTeamsWithTeams = useMemo(() => {
    const visibleTeams = gameTeamsWithTeamsBase.filter((item) => {
      if (!item?.outOfCompetition) {
        return true
      }

      if (canManageOutOfCompetitionVisibility) {
        return showOutOfCompetitionTeams
      }

      return userParticipationTeamIds.has(normalizeId(item?.teamId))
    })

    const sorted = [...visibleTeams]

    if (sortMode === 'registration') {
      sorted.sort((a, b) => {
        if (a.registrationOrder !== b.registrationOrder) {
          return a.registrationOrder - b.registrationOrder
        }
        return (a?.team?.name || '').localeCompare(
          (b?.team?.name || '').trim(),
          'ru',
        )
      })
      return sorted
    }

    sorted.sort((a, b) => {
      const aPlace = Number(a?.computedTeam?.place)
      const bPlace = Number(b?.computedTeam?.place)
      const aHasPlace = Number.isFinite(aPlace)
      const bHasPlace = Number.isFinite(bPlace)

      if (aHasPlace && bHasPlace && aPlace !== bPlace) {
        return aPlace - bPlace
      }
      if (aHasPlace && !bHasPlace) {
        return -1
      }
      if (!aHasPlace && bHasPlace) {
        return 1
      }

      return (a?.team?.name || '').localeCompare(
        (b?.team?.name || '').trim(),
        'ru',
      )
    })

    return sorted
  }, [
    canManageOutOfCompetitionVisibility,
    gameTeamsWithTeamsBase,
    showOutOfCompetitionTeams,
    sortMode,
    userParticipationTeamIds,
  ])

  const totalSeconds = getSecondsBetween(game.dateStartFact, game.dateEndFact)

  const tableTitleHeight = 60
  const rowHeight = 60
  // const breakDuration = game.breakDuration ?? 0
  const tasksCount = tasks?.length ?? 0
  const breakDuration = Number(game.breakDuration) || 0
  const taskFailurePenalty = game.taskFailurePenalty ?? 0
  const isTeamFinishedForAnimation = ({ computedTeam, endTime, activeNum }) => {
    if (computedTeam && typeof computedTeam.hasStopGame === 'boolean') {
      return !computedTeam.hasStopGame
    }

    const numericActiveNum = Number(activeNum)
    if (Number.isFinite(numericActiveNum) && numericActiveNum >= tasksCount) {
      return true
    }

    if (Array.isArray(endTime) && tasksCount > 0 && endTime[tasksCount - 1]) {
      return true
    }

    return false
  }

  const teamsAnimateSteps = gameTeamsWithTeams.map((teamEntry) => {
    const { computedTeam, startTime, endTime } = teamEntry
    const tempResult = []
    for (let i = 0; i < tasksCount; i++) {
      const prevSum = i === 0 ? 0 : tempResult[i - 1]
      const task = tasks[i]
      const taskDuration = getTaskDurationSeconds(game, task)
      if (task.canceled || task.isBonusTask) {
        tempResult.push(prevSum)
      } else if (computedTeam && Array.isArray(computedTeam.taskResults)) {
        const computedTask = computedTeam.taskResults[i]
        const computedSeconds = Number(computedTask?.normalizedSeconds)
        tempResult.push(
          prevSum +
            (Number.isFinite(computedSeconds) ? computedSeconds : taskDuration),
        )
      } else if (!endTime[i] || !startTime[i]) {
        tempResult.push(prevSum + taskDuration)
      } else {
        tempResult.push(prevSum + getSecondsBetween(startTime[i], endTime[i]))
      }
      // if (breakDuration > 0 && i < tasksCount - 1)
      //   tempResult.push(tempResult[i] + breakDuration)
    }

    return tempResult
  })

  const teamsFinishFlags = gameTeamsWithTeams.map((item) =>
    isTeamFinishedForAnimation({
      computedTeam: item?.computedTeam || null,
      endTime: item?.endTime,
      activeNum: item?.activeNum,
    }),
  )

  const teamTotalTimes = teamsAnimateSteps.map((steps) => {
    if (!Array.isArray(steps) || steps.length === 0) {
      return 0
    }
    return Number(steps[steps.length - 1]) || 0
  })

  const finishedTeamTimes = teamTotalTimes.filter(
    (time, index) =>
      teamsFinishFlags[index] && Number.isFinite(time) && time > 0,
  )
  const allTeamTimes = teamTotalTimes.filter(
    (time) => Number.isFinite(time) && time > 0,
  )
  const maxTeamTime =
    (finishedTeamTimes.length > 0
      ? Math.max(...finishedTeamTimes)
      : allTeamTimes.length > 0
        ? Math.max(...allTeamTimes)
        : 0) || 1
  const animationSeconds = Math.round(maxTeamTime)
  const animationDuration = isForceFinished ? 0 : duration

  const preparedTeamsAnimateSteps = teamsAnimateSteps.map((item) =>
    item.map((el) => {
      const clamped = Math.min(Number(el) || 0, maxTeamTime)
      return (clamped * 0.99) / maxTeamTime
    }),
  )
  const bestTaskTimeByIndex = Array.from(
    { length: tasksCount },
    (_, taskIndex) => {
      const task = tasks[taskIndex]
      if (task?.isBonusTask) {
        return null
      }

      let best = Number.POSITIVE_INFINITY
      teamsAnimateSteps.forEach((timeResults, teamIndex) => {
        const team = gameTeamsWithTeams[teamIndex]
        if (team?.computedTeam?.taskResults?.[taskIndex]?.isFailedTask || team?.taskFailures?.some((failure) => Number(failure.taskIndex) === taskIndex)) return
        const current = Number(timeResults?.[taskIndex])
        const previous =
          taskIndex > 0 ? Number(timeResults?.[taskIndex - 1]) : 0
        if (!Number.isFinite(current) || !Number.isFinite(previous)) {
          return
        }

        const timeSpent = current - previous
        if (Number.isFinite(timeSpent) && timeSpent >= 0 && timeSpent < best) {
          best = timeSpent
        }
      })

      return Number.isFinite(best) && best < Number.POSITIVE_INFINITY
        ? best
        : null
    },
  )

  const teamSegmentSpeedModes = teamsAnimateSteps.map((timeResults) =>
    Array.from({ length: tasksCount }, (_, taskIndex) => {
      const task = tasks[taskIndex]
      if (task?.isBonusTask || task?.canceled) {
        return 'normal'
      }

      const current = Number(timeResults?.[taskIndex])
      const previous = taskIndex > 0 ? Number(timeResults?.[taskIndex - 1]) : 0
      if (!Number.isFinite(current) || !Number.isFinite(previous)) {
        return 'normal'
      }

      const timeSpent = current - previous
      const taskDuration = getTaskDurationSeconds(game, tasks[taskIndex])
      if (!Number.isFinite(timeSpent) || timeSpent < 0 || taskDuration <= 0) {
        return 'normal'
      }

      if (timeSpent < taskDuration / 3) {
        return 'blaze'
      }

      if (timeSpent < (taskDuration * 2) / 3) {
        return 'fast'
      }

      return 'normal'
    }),
  )

  const teamSpeedTonePoints = teamSegmentSpeedModes.map((segmentModes) => {
    const points = Array.from({ length: tasksCount + 2 }, () => 'normal')
    if (tasksCount === 0) {
      return points
    }

    points[0] = segmentModes[0] || 'normal'
    for (let taskIndex = 0; taskIndex < tasksCount; taskIndex++) {
      const currentTone = segmentModes[taskIndex] || 'normal'
      points[taskIndex + 1] = currentTone
    }
    points[tasksCount + 1] = 'normal'

    return points
  })

  const teamsTaskPenalty = gameTeamsWithTeams.map(
    ({ computedTeam, findedPenaltyCodes, startTime, endTime, wrongCodes }) => {
      if (computedTeam && Array.isArray(computedTeam.taskResults)) {
        return (tasks ?? []).map((_, taskIndex) => {
          const value = Number(
            computedTeam.taskResults?.[taskIndex]?.penaltySeconds,
          )
          return Number.isFinite(value) ? value : 0
        })
      }

      const tempResult = Array(tasksCount).fill(0)
      if (findedPenaltyCodes?.length > 0) {
        for (let i = 0; i < findedPenaltyCodes.length; i++) {
          if (findedPenaltyCodes[i]?.length > 0) {
            const codes = new Set(
              findedPenaltyCodes[i].map(normalizeClassicCode).filter(Boolean),
            )
            const penaltyCodes = Array.isArray(tasks?.[i]?.penaltyCodes)
              ? tasks[i].penaltyCodes
              : []
            const penalty = penaltyCodes
              .filter(({ code } = {}) =>
                codes.has(normalizeClassicCode(code)),
              )
              .reduce((sum, item) => sum + (Number(item?.penalty) || 0), 0)
            tempResult[i] += penalty
          }
        }
      }
      if (taskFailurePenalty) {
        for (let i = 0; i < tasksCount; i++) {
          if (!tasks[i].isBonusTask && (!endTime[i] || !startTime[i])) {
            tempResult[i] += taskFailurePenalty
          }
        }
      }
      if (
        typeof game.manyCodesPenalty === 'object' &&
        game.manyCodesPenalty[0] > 0 &&
        typeof wrongCodes === 'object' &&
        wrongCodes !== null
      ) {
        const [maxCodes, penaltyForMaxCodes] = game.manyCodesPenalty
        for (let i = 0; i < tasksCount; i++) {
          if (
            typeof wrongCodes[i] === 'object' &&
            wrongCodes[i] !== null &&
            wrongCodes[i].length >= maxCodes
          ) {
            tempResult[i] +=
              Math.floor(wrongCodes[i].length / maxCodes) * penaltyForMaxCodes
          }
        }
      }
      return tempResult
    },
  )

  const teamsTaskBonus = gameTeamsWithTeams.map(
    ({ computedTeam, findedBonusCodes }) => {
      if (computedTeam && Array.isArray(computedTeam.taskResults)) {
        return (tasks ?? []).map((_, taskIndex) => {
          const value = Number(
            (Number(computedTeam.taskResults?.[taskIndex]?.bonusSeconds) || 0) + (Number(computedTeam.taskResults?.[taskIndex]?.timeBonusSeconds) || 0) + (Number(computedTeam.taskResults?.[taskIndex]?.itemBonusSeconds) || 0),
          )
          return Number.isFinite(value) ? value : 0
        })
      }

      const tempResult = []
      if (findedBonusCodes?.length > 0) {
        for (let i = 0; i < findedBonusCodes.length; i++) {
          if (findedBonusCodes[i]?.length > 0) {
            const codes = new Set(
              findedBonusCodes[i].map(normalizeClassicCode).filter(Boolean),
            )
            const bonusCodes = Array.isArray(tasks?.[i]?.bonusCodes)
              ? tasks[i].bonusCodes
              : []
            const bonus = bonusCodes
              .filter(({ code } = {}) =>
                codes.has(normalizeClassicCode(code)),
              )
              .reduce((sum, item) => sum + (Number(item?.bonus) || 0), 0)
            tempResult.push(bonus)
          } else {
            tempResult.push(0)
          }
        }
      }
      return tempResult
    },
  )
  const teamsTaskAdjustments = gameTeamsWithTeams.map(({ computedTeam }) => {
    if (computedTeam && Array.isArray(computedTeam.taskResults)) {
      return (tasks ?? []).map((_, taskIndex) => {
        const taskAdjustments =
          computedTeam.taskResults?.[taskIndex]?.adjustments
        return Array.isArray(taskAdjustments) ? taskAdjustments : []
      })
    }

    return Array.from({ length: tasksCount }, () => [])
  })

  const totalPenalty = gameTeamsWithTeams.map(({ computedTeam }, index) => {
    if (computedTeam) {
      return (
        (Number(computedTeam.failurePenaltySeconds) || 0) +
        (Number(computedTeam.codePenaltySeconds) || 0) +
        (Number(computedTeam.manyWrongCodePenaltySeconds) || 0) +
        (Number(computedTeam.prequelPenaltySeconds) || 0) +
        (Number(computedTeam.prequelWrongPenaltySeconds) || 0)
      )
    }
    return teamsTaskPenalty[index].reduce((sum, penalty) => sum + penalty, 0)
  })
  const totalBonus = gameTeamsWithTeams.map(({ computedTeam }, index) => {
    if (computedTeam) {
      return (
        (Number(computedTeam.codeBonusSeconds) || 0) +
        (Number(computedTeam.taskTimeBonusSeconds) || 0) +
        (Number(computedTeam.prequelBonusSeconds) || 0)
      )
    }
    return teamsTaskBonus[index].reduce((sum, bonus) => sum + bonus, 0)
  })
  const totalAddings = gameTeamsWithTeams.map(
    ({ computedTeam, timeAddings = [] }) => {
      if (computedTeam) {
        return Number(computedTeam.addingsSeconds) || 0
      }
      return timeAddings.reduce(
        (acc, item) =>
          normalizeTimeAddingScope(item) === 'total_adjustment'
            ? acc + (Number(item?.time) || 0)
            : acc,
        0,
      )
    },
  )

  const totalTeamsTime = gameTeamsWithTeams.map(({ computedTeam }, index) => {
    if (computedTeam) {
      return Number(computedTeam.baseSeconds) || 0
    }
    const timeArray = teamsAnimateSteps[index] || []
    return timeArray[timeArray.length - 1]
  })

  const totalTeamsTimeWithBonusAndPenalty = gameTeamsWithTeams.map(
    ({ computedTeam }, index) => {
      if (computedTeam) {
        return Number(computedTeam.finalSeconds) || 0
      }
      const totalTime = totalTeamsTime[index]
      return (
        totalTime +
        totalPenalty[index] -
        totalBonus[index] +
        totalAddings[index]
      )
    },
  )
  const totalTeamsAdjustments = gameTeamsWithTeams.map(
    ({ computedTeam, timeAddings = [] }, index) => {
      const fromComputedTasks =
        computedTeam && Array.isArray(computedTeam.taskResults)
          ? computedTeam.taskResults.flatMap((taskResult, taskIndex) => {
              const taskTitle =
                typeof taskResult?.taskTitle === 'string' &&
                taskResult.taskTitle.trim().length > 0
                  ? taskResult.taskTitle.trim()
                  : typeof tasks?.[taskIndex]?.title === 'string' &&
                      tasks[taskIndex].title.trim().length > 0
                    ? tasks[taskIndex].title.trim()
                    : ''
              const taskPrefix = taskTitle ? `Задание «${taskTitle}»: ` : ''
              const rawAdjustments = Array.isArray(taskResult?.adjustments)
                ? taskResult.adjustments
                : []

              return rawAdjustments
                .map((item) => {
                  const type = item?.type === 'bonus' ? 'bonus' : 'penalty'
                  const numericSeconds = Number(item?.seconds)
                  const absSeconds = Number.isFinite(numericSeconds)
                    ? Math.abs(numericSeconds)
                    : 0

                  if (!(absSeconds > 0)) {
                    return null
                  }

                  return {
                    type,
                    seconds: absSeconds,
                    display: item?.display || toHHMMSS(absSeconds, true),
                    description:
                      taskPrefix +
                      (item?.description || item?.name || 'Корректировка') +
                      (item?.includedInTaskTime ? ' (уже учтён во времени задания)' : ''),
                  }
                })
                .filter(Boolean)
            })
          : []

      const fromComputedAddings =
        computedTeam && Array.isArray(computedTeam.addings)
          ? computedTeam.addings
              .filter((item) => !['item_time_rewind', 'item_time_freeze', 'item_penalty_shield', 'item_penalty_erase'].includes(item.source))
              .map((item) => {
                const rawSeconds = Number(item?.seconds)
                const absSeconds = Number.isFinite(rawSeconds)
                  ? Math.abs(rawSeconds)
                  : 0
                if (!(absSeconds > 0)) {
                  return null
                }

                return {
                  type:
                    item?.type === 'bonus' || rawSeconds < 0
                      ? 'bonus'
                      : 'penalty',
                  seconds: absSeconds,
                  display: item?.display || toHHMMSS(absSeconds, true),
                  description: getResultAdjustmentDescription(item, rawSeconds),
                }
              })
              .filter(Boolean)
          : []

      const fromComputedPrequel =
        computedTeam?.prequel && computedTeam.prequel.enabled
          ? [
              ...(Array.isArray(computedTeam.prequel.bonusItems)
                ? computedTeam.prequel.bonusItems.map((item) => ({
                    type: 'bonus',
                    seconds: Math.abs(Number(item?.value) || 0),
                    display: formatPrequelValue(item?.value, game?.type),
                    description:
                      typeof item?.description === 'string' &&
                      item.description.trim()
                        ? `${item.prequelTitle ? `${item.prequelTitle}: ` : 'Приквел: '}${item.description.trim()}`
                        : item?.code
                          ? `Приквел: бонусный код ${item.code}`
                          : 'Приквел: бонус',
                  }))
                : []),
              ...(Array.isArray(computedTeam.prequel.penaltyItems)
                ? computedTeam.prequel.penaltyItems.map((item) => ({
                    type: 'penalty',
                    seconds: Math.abs(Number(item?.value) || 0),
                    display: formatPrequelValue(item?.value, game?.type),
                    description:
                      typeof item?.description === 'string' &&
                      item.description.trim()
                        ? `${item.prequelTitle ? `${item.prequelTitle}: ` : 'Приквел: '}${item.description.trim()}`
                        : item?.code
                          ? `Приквел: штрафной код ${item.code}`
                          : 'Приквел: штраф',
                  }))
                : []),
              ...(Array.isArray(computedTeam.prequel.wrongLimitPenaltyItems)
                ? computedTeam.prequel.wrongLimitPenaltyItems.map((item) => ({
                    type: 'penalty',
                    seconds: Math.abs(Number(item?.value) || 0),
                    display: formatPrequelValue(item?.value, game?.type),
                    description:
                      typeof item?.description === 'string' &&
                      item.description.trim()
                        ? `Приквел: ${item.description.trim()}`
                        : 'Приквел: штраф за лимит неверных кодов',
                  }))
                : []),
            ].filter((item) => item.seconds > 0)
          : []

      const fromLegacyAddings =
        !computedTeam && Array.isArray(timeAddings)
          ? timeAddings
              .filter(
                (item) =>
                  !isCaptainForceClueAdding(item) &&
                  (normalizeTimeAddingScope(item) === 'total_adjustment' ||
                    item?.showInAdjustments === true),
              )
              .map((item) => {
                const rawSeconds = Number(item?.time)
                const absSeconds = Number.isFinite(rawSeconds)
                  ? Math.abs(rawSeconds)
                  : 0
                if (!(absSeconds > 0)) {
                  return null
                }

                return {
                  type: rawSeconds < 0 ? 'bonus' : 'penalty',
                  seconds: absSeconds,
                  display: toHHMMSS(absSeconds, true),
                  description: getResultAdjustmentDescription(item, rawSeconds),
                }
              })
              .filter(Boolean)
          : []

      const fromTaskAdjustments = !computedTeam
        ? Array.isArray(teamsTaskAdjustments[index])
          ? teamsTaskAdjustments[index]
              .flat()
              .map((item) => {
                const type = item?.type === 'bonus' ? 'bonus' : 'penalty'
                const numericSeconds = Number(item?.seconds)
                const absSeconds = Number.isFinite(numericSeconds)
                  ? Math.abs(numericSeconds)
                  : 0
                if (!(absSeconds > 0)) {
                  return null
                }
                return {
                  ...item,
                  type,
                  seconds: absSeconds,
                  display: item?.display || toHHMMSS(absSeconds, true),
                }
              })
              .filter(Boolean)
          : []
        : []

      return [
        ...fromComputedTasks,
        ...fromTaskAdjustments,
        ...fromComputedPrequel,
        ...fromComputedAddings,
        ...fromLegacyAddings,
      ]
    },
  )

  const prequelSummaryTeams = gameTeamsWithTeams
    .map(({ team, teamId, outOfCompetition, computedTeam }) => ({
      teamId,
      teamName: team?.name || 'Без названия',
      outOfCompetition: Boolean(outOfCompetition),
      prequel: computedTeam?.prequel || null,
    }))
    .filter(
      ({ prequel }) =>
        prequel?.enabled &&
        ((Array.isArray(prequel?.bonusItems) &&
          prequel.bonusItems.length > 0) ||
          (Array.isArray(prequel?.penaltyItems) &&
            prequel.penaltyItems.length > 0) ||
          (Array.isArray(prequel?.wrongLimitPenaltyItems) &&
            prequel.wrongLimitPenaltyItems.length > 0) ||
          (Array.isArray(prequel?.storyEffects) &&
            prequel.storyEffects.length > 0)),
    )

  const fallbackPlaces = totalTeamsTimeWithBonusAndPenalty.map(
    (time) =>
      totalTeamsTimeWithBonusAndPenalty.filter((totalTime) => totalTime <= time)
        .length,
  )
  const orderPlaces = gameTeamsWithTeams.map(({ computedTeam }, index) => {
    const computedPlace = Number(computedTeam?.place)
    if (Number.isFinite(computedPlace)) {
      return computedPlace
    }
    return fallbackPlaces[index]
  })

  const stapWidth = 120
  const animateSteps = Array.from(
    { length: tasksCount + 1 },
    (_, i) => i * stapWidth,
  )
  animateSteps.push(animateSteps[animateSteps.length - 1] + 450)
  const tableBorderColor = isDarkTheme
    ? 'rgba(0, 209, 255, 0.26)'
    : 'rgba(15, 23, 42, 0.18)'

  useEffect(() => {
    setStart(false)
    setIsForceFinished(false)
    setActiveAdjustmentKey(null)
  }, [game?._id, game?.updatedAt])

  useEffect(() => {
    const measureWidth = () => {
      if (tableInnerRef.current) {
        setTableWrapperWidth(
          tableInnerRef.current.getBoundingClientRect().width,
        )
      }
    }

    measureWidth()

    const onResize = () => requestAnimationFrame(measureWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const handleTableMouseDown = (event) => {
    if (event.button !== 0) {
      return
    }

    const container = tableScrollRef.current
    if (!container) {
      return
    }

    tableDragStateRef.current = {
      isActive: true,
      startX: event.clientX,
      scrollLeft: container.scrollLeft,
    }
    setIsTableDragging(true)
  }

  const handleTableMouseMove = (event) => {
    const container = tableScrollRef.current
    const dragState = tableDragStateRef.current
    if (!container || !dragState.isActive) {
      return
    }

    const deltaX = event.clientX - dragState.startX
    container.scrollLeft = dragState.scrollLeft - deltaX
    event.preventDefault()
  }

  const stopTableDragging = () => {
    if (!tableDragStateRef.current.isActive) {
      return
    }

    tableDragStateRef.current.isActive = false
    setIsTableDragging(false)
  }

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-slate-100 text-slate-900 dark:bg-[#040812] dark:text-slate-100">
      <div className="relative z-50 px-2 pb-2 pt-14 md:px-4">
        <div className="mx-auto w-fit rounded-3xl border border-slate-200/80 bg-white/82 p-3 shadow-[0_12px_38px_rgba(2,8,23,0.18)] backdrop-blur-sm dark:border-[#00D1FF]/34 dark:bg-[#070015]/86 dark:shadow-[0_0_0_1px_rgba(0,209,255,0.16),0_0_24px_rgba(122,0,255,0.16),0_24px_52px_rgba(0,0,0,0.6)]">
          <div className="h-[30px] text-center text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {game.name}
          </div>
          <div className="flex flex-col items-center mt-2 mb-2 gap-y-2">
            <div className="flex items-center justify-center gap-x-2">
              <div className="text-xs tablet:text-sm">
                Скорость демонстрации:
              </div>
              <select
                className="px-3 py-1 transition border rounded-lg outline-none cursor-pointer border-slate-300 bg-white/90 text-slate-800 focus:border-cyan-400 focus:ring-1 focus:ring-cyan-300 dark:border-cyan-500/35 dark:bg-slate-900/70 dark:text-slate-100 dark:focus:border-cyan-400 dark:focus:ring-cyan-500/30"
                value={String(duration)}
                onChange={(e) => setDuration(Number(e.target.value))}
              >
                <option value={0.01}>Без демонистрации</option>
                <option value={10}>Быстро</option>
                <option value={40}>Нормально</option>
                <option value={80}>Медленно</option>
              </select>
            </div>
            <div className="flex items-center justify-center gap-x-2">
              <div className="text-xs tablet:text-sm">Сортировка:</div>
              <select
                className="px-3 py-1 transition border rounded-lg outline-none cursor-pointer border-slate-300 bg-white/90 text-slate-800 focus:border-cyan-400 focus:ring-1 focus:ring-cyan-300 dark:border-cyan-500/35 dark:bg-slate-900/70 dark:text-slate-100 dark:focus:border-cyan-400 dark:focus:ring-cyan-500/30"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value)}
              >
                <option value="registration">По регистрации</option>
                <option value="result">По результативности</option>
              </select>
            </div>
            {canManageOutOfCompetitionVisibility && hasOutOfCompetitionTeams ? (
              <label className="flex items-center justify-center text-xs gap-x-2 tablet:text-sm text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  className="w-4 h-4 rounded border-slate-300 text-cyan-600 focus:ring-cyan-500 dark:border-slate-600 dark:bg-slate-900"
                  checked={showOutOfCompetitionTeams}
                  onChange={(event) =>
                    setShowOutOfCompetitionTeams(Boolean(event.target.checked))
                  }
                />
                Показывать команды Вне зачёта
              </label>
            ) : null}
            <div className="flex items-center justify-center mt-1 gap-x-2">
              <button
                type="button"
                className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-cyan-300 bg-cyan-50/90 px-5 py-2 text-base font-semibold text-cyan-700 transition hover:border-cyan-500 hover:bg-cyan-100 dark:border-[#00D1FF]/45 dark:bg-[#00D1FF]/14 dark:text-[#bdf4ff] dark:shadow-[0_0_0_1px_rgba(0,209,255,0.16),0_0_14px_rgba(0,209,255,0.2)] dark:hover:bg-[#00D1FF]/24 dark:hover:text-[#e9fbff]"
                onClick={() => {
                  setActiveAdjustmentKey(null)
                  if (start) {
                    setStart(false)
                    setIsForceFinished(false)
                    return
                  }

                  setIsForceFinished(false)
                  setStart(true)
                }}
              >
                {start ? 'Сброс' : 'Старт'}
              </button>
              {start && !isForceFinished ? (
                <button
                  type="button"
                  className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-violet-300 bg-violet-50/90 px-5 py-2 text-base font-semibold text-violet-700 transition hover:border-violet-500 hover:bg-violet-100 dark:border-[#7A00FF]/45 dark:bg-[#7A00FF]/16 dark:text-[#ddc8ff] dark:shadow-[0_0_0_1px_rgba(122,0,255,0.18),0_0_14px_rgba(122,0,255,0.22)] dark:hover:bg-[#7A00FF]/24 dark:hover:text-[#f0e5ff]"
                  onClick={() => {
                    setActiveAdjustmentKey(null)
                    setIsForceFinished(true)
                  }}
                >
                  Финишировать
                </button>
              ) : null}
            </div>
          </div>
          <div className="flex justify-center mb-3 font-semibold gap-x-1 text-slate-800 dark:text-slate-100">
            <div>
              {breakDuration > 0
                ? 'Время игры (без учета перерывов):'
                : 'Время игры:'}
            </div>
            <Time
              start={start}
              seconds={animationSeconds}
              duration={animationDuration}
              forceFinish={isForceFinished}
            />
          </div>
        </div>
      </div>
      <div
        ref={tableScrollRef}
        className={cn(
          'relative z-50 px-2 pb-8 overflow-x-auto md:px-4',
          isTableDragging ? 'cursor-grabbing select-none' : 'cursor-grab',
        )}
        onMouseDown={handleTableMouseDown}
        onMouseMove={handleTableMouseMove}
        onMouseUp={stopTableDragging}
        onMouseLeave={stopTableDragging}
      >
        <div
          className="tablet:mx-auto"
          style={{ width: tableWrapperWidth ?? 'fit-content' }}
        >
          <div
            ref={tableInnerRef}
            className="w-max overflow-x-hidden overflow-y-visible rounded-2xl border border-slate-300/70 bg-white/85 text-slate-800 shadow-[0_10px_26px_rgba(2,8,23,0.14)] origin-left -translate-y-[19%] tablet:-translate-y-[12%] laptop:translate-y-0 scale-[60%] tablet:scale-75 laptop:scale-100 dark:border-[#00D1FF]/32 dark:bg-[#060d20]/92 dark:text-slate-100 dark:shadow-[0_0_0_1px_rgba(0,209,255,0.14),0_0_26px_rgba(0,209,255,0.12),0_22px_42px_rgba(0,0,0,0.55)]"
            style={{
              position: 'relative',
              display: 'flex',
              flexDirection: 'row',
              flexWrap: 'nowrap',
              height: gameTeamsWithTeams.length * rowHeight + 100,
            }}
          >
            <div
              style={{
                height: '100%',
                width: 200,
                minWidth: 200,
                borderRight: `1px solid ${tableBorderColor}`,
              }}
            >
              <div
                style={{
                  borderRight: `1px solid ${tableBorderColor}`,
                  height: '100%',
                  width: '100%',
                }}
              >
                <div
                  className="flex flex-col items-center bg-slate-100/75 px-1 font-bold dark:bg-[#081226]/95"
                  style={{
                    width: '100%',
                    borderBottom: `1px solid ${tableBorderColor}`,
                    lineHeight: '10px',
                    fontSize: '12px',
                    textAlign: 'center',
                    height: tableTitleHeight,
                    minHeight: tableTitleHeight,
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    // marginBottom: tableTitleHeight - 40,
                  }}
                >
                  Команды
                </div>
                {gameTeamsWithTeams.map(({ team, outOfCompetition }, index) => {
                  return (
                    <motion.div
                      key={'order' + index}
                      animate={{
                        opacity: isForceFinished ? 1 : start ? [0, 0, 1] : 0,
                      }}
                      transition={{
                        ease: 'linear',
                        duration: isForceFinished
                          ? 0
                          : start
                            ? animationDuration
                            : 0,
                        times: isForceFinished
                          ? undefined
                          : start
                            ? [0, 0.99, 1]
                            : 0,
                      }}
                      className="flex items-center justify-center w-full gap-2 px-2 text-lg leading-5 text-center text-slate-900 dark:text-slate-100"
                      style={{
                        height: rowHeight,
                        minHeight: rowHeight,
                      }}
                    >
                      {/* <Image
                    height={30}
                    width={30}
                    src={`/img/medals/${place}.svg`}
                  /> */}
                      {outOfCompetition ? (
                        <span className="inline-flex shrink-0 items-center rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                          ВЗ
                        </span>
                      ) : null}
                      <span className="min-w-0 truncate">{team?.name}</span>
                    </motion.div>
                  )
                })}
              </div>
            </div>
            {tasks.map(({ title, isBonusTask }, index) => (
              <div
                key={'task' + index}
                style={{
                  height: '100%',
                  width: 120,
                  minWidth: 120,
                }}
              >
                <div
                  style={{
                    borderRight: `1px solid ${tableBorderColor}`,
                    height: '100%',
                    width: '100%',
                  }}
                >
                  <div
                    className="flex flex-col items-center justify-center gap-1 bg-slate-100/75 px-1 leading-3 dark:bg-[#081226]/95"
                    style={{
                      width: '100%',
                      borderBottom: `1px solid ${tableBorderColor}`,
                      fontSize: '12px',
                      textAlign: 'center',
                      height: tableTitleHeight,
                      minHeight: tableTitleHeight,
                      display: 'flex',
                      justifyContent: 'center',
                      alignItems: 'center',
                      // marginBottom: tableTitleHeight - 40,
                    }}
                  >
                    <span>{title}</span>
                    {isBonusTask ? (
                      <span className="inline-flex items-center rounded-md border border-violet-300 bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-violet-700 dark:border-[#7A00FF]/50 dark:bg-[#7A00FF]/18 dark:text-[#e4d7ff]">
                        БОНУСНОЕ
                      </span>
                    ) : null}
                  </div>
                  {teamsAnimateSteps.map((timeResults, i) => {
                    const time = timeResults[index]
                    const timeResult =
                      time - (index > 0 ? timeResults[index - 1] : 0)
                    const delay =
                      time / maxTeamTime > 1
                        ? animationDuration
                        : (time / maxTeamTime) * animationDuration
                    const clues = getTimedCluesCountForTask(game, tasks[index], timeResult)
                    const taskDuration = getTaskDurationSeconds(game, tasks[index])
                    const isFailedTask = Boolean(gameTeamsWithTeams[i]?.computedTeam?.taskResults?.[index]?.isFailedTask || gameTeamsWithTeams[i]?.taskFailures?.some((failure) => Number(failure.taskIndex) === index))

                    return (
                      <TimeResult
                        key={'team' + i + 'task' + index}
                        variantTitle={gameTeamsWithTeams[i]?.computedTeam?.taskResults?.[index]?.variantTitle || ''}
                        itemEffects={gameTeamsWithTeams[i]?.computedTeam?.taskResults?.[index]?.itemEffects || []}
                        start={start}
                        delay={delay}
                        timeResult={timeResult}
                        isBonusTask={isBonusTask}
                        color={
                          isFailedTask || (taskDuration > 0 && timeResult >= taskDuration)
                            ? 'red'
                            : clues === 0
                              ? 'green'
                              : clues === 1
                                ? 'blue'
                                : ''
                        }
                        penalty={teamsTaskPenalty[i][index]}
                        bonus={teamsTaskBonus[i][index]}
                        adjustments={teamsTaskAdjustments[i][index]}
                        adjustmentKey={`task-${i}-${index}`}
                        activeAdjustmentKey={activeAdjustmentKey}
                        setActiveAdjustmentKey={setActiveAdjustmentKey}
                        showBestCup={
                          !isBonusTask &&
                          !isFailedTask &&
                          Number.isFinite(bestTaskTimeByIndex[index]) &&
                          timeResult === bestTaskTimeByIndex[index]
                        }
                        openTooltipUpward={i >= gameTeamsWithTeams.length - 2}
                        rowHeight={rowHeight}
                        forceFinish={isForceFinished}
                      />
                    )
                  })}
                </div>
              </div>
            ))}
            <div
              style={{
                height: '100%',
                width: 30,
                minWidth: 30,
              }}
            >
              {/* <div
        className="absolute top-0 bottom-0 w-full bg-repeat opacity-30"
        style={{
          background: 'url("/img/asfalt.jpg")',
          backgroundSize: '10%',
          // backgroundColor: '#000000',
          // backgroundOpacity: 2,
          // filter: 'alpha(opacity=60)',
        }}
      /> */}
              <div
                className="bg-repeat"
                style={{
                  borderRight: `1px solid ${tableBorderColor}`,
                  height: '100%',
                  width: '100%',
                  background: 'url("/img/finish.jpg")',
                  backgroundSize: '34%',
                  opacity: isDarkTheme ? 0.58 : 1,
                  filter: isDarkTheme
                    ? 'saturate(0.7) brightness(0.75)'
                    : undefined,
                }}
              />
            </div>
            <div
              style={{
                height: '100%',
                width: 120,
                minWidth: 120,
              }}
            >
              <div
                style={{
                  borderRight: `1px solid ${tableBorderColor}`,
                  height: '100%',
                  width: '100%',
                }}
              >
                <div
                  className="bg-slate-100/75 px-1 font-bold dark:bg-[#081226]/95"
                  style={{
                    width: '100%',
                    borderBottom: `1px solid ${tableBorderColor}`,
                    lineHeight: '10px',
                    fontSize: '12px',
                    textAlign: 'center',
                    height: tableTitleHeight,
                    minHeight: tableTitleHeight,
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    // marginBottom: tableTitleHeight - 40,
                  }}
                >
                  РЕЗУЛЬТАТ
                </div>
                {totalTeamsTime.map((timeResult, index) => {
                  const delay =
                    timeResult / maxTeamTime > 1
                      ? animationDuration
                      : (timeResult / maxTeamTime) * animationDuration
                  return (
                    <TimeResult
                      key={'team' + index + 'result'}
                      start={start}
                      delay={delay}
                      timeResult={timeResult}
                      penalty={
                        totalPenalty[index] +
                        (totalAddings[index] > 0 ? totalAddings[index] : 0)
                      }
                      bonus={
                        totalBonus[index] -
                        (totalAddings[index] < 0 ? totalAddings[index] : 0)
                      }
                      adjustments={totalTeamsAdjustments[index]}
                      adjustmentKey={`result-${index}`}
                      activeAdjustmentKey={activeAdjustmentKey}
                      setActiveAdjustmentKey={setActiveAdjustmentKey}
                      addings={totalAddings[index]}
                      openTooltipUpward={index >= gameTeamsWithTeams.length - 2}
                      rowHeight={rowHeight}
                      forceFinish={isForceFinished}
                    />
                  )
                })}
              </div>
            </div>
            <div
              style={{
                height: '100%',
                width: 120,
                minWidth: 120,
              }}
            >
              <div
                style={{
                  borderRight: `1px solid ${tableBorderColor}`,
                  height: '100%',
                  width: '100%',
                }}
              >
                <div
                  className="flex flex-col items-center bg-slate-100/75 px-1 font-bold dark:bg-[#081226]/95"
                  style={{
                    width: '100%',
                    borderBottom: `1px solid ${tableBorderColor}`,
                    lineHeight: '10px',
                    fontSize: '12px',
                    textAlign: 'center',
                    height: tableTitleHeight,
                    minHeight: tableTitleHeight,
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    // marginBottom: tableTitleHeight - 40,
                  }}
                >
                  ИТОГО
                  <span className="text-xs leading-[10px]">
                    с учетом бонусов и штрафов
                  </span>
                  <span className="text-xs leading-[10px] text-rose-700 dark:text-rose-300">
                    (отставание от предыдущего)
                  </span>
                </div>
                {totalTeamsTimeWithBonusAndPenalty.map((timeResult, index) => {
                  // const delay =
                  //   totalTeamsTime[index] / totalSeconds > 1
                  //     ? duration
                  //     : (totalTeamsTime[index] / totalSeconds) * duration
                  const order = orderPlaces[index]
                  const prevOrderTeamIndex =
                    orderPlaces[index] > 1
                      ? orderPlaces.findIndex((o) => o === order - 1)
                      : 0
                  const prevTime =
                    totalTeamsTimeWithBonusAndPenalty[prevOrderTeamIndex]
                  return (
                    <TimeResult
                      key={'team' + index + 'result'}
                      start={start}
                      delay={animationDuration}
                      timeResult={timeResult}
                      rowHeight={rowHeight}
                      isGapFromPrevious
                      penalty={
                        orderPlaces[index] > 1
                          ? timeResult - prevTime
                          : undefined
                      }
                      adjustmentKey={`total-${index}`}
                      activeAdjustmentKey={activeAdjustmentKey}
                      setActiveAdjustmentKey={setActiveAdjustmentKey}
                      openTooltipUpward={index >= gameTeamsWithTeams.length - 2}
                      forceFinish={isForceFinished}
                    />
                  )
                })}
              </div>
            </div>
            <div
              className="flex flex-col items-end"
              style={{
                height: '100%',
                width: 240,
                minWidth: 240,
                paddingTop: tableTitleHeight,
                // borderRight: '1px solid',
              }}
            >
              {orderPlaces.map((place, index) => {
                // if (place === 1 || place === 2 || place === 3)
                // const time =
                //   preparedTeamsAnimateSteps[index][
                //     preparedTeamsAnimateSteps[index].length - 1
                //   ] > 0.99
                //     ? 0.99
                //     : preparedTeamsAnimateSteps[index][
                //         preparedTeamsAnimateSteps[index].length - 1
                //       ]
                return (
                  <motion.div
                    key={'order' + index}
                    animate={{
                      opacity: isForceFinished ? 1 : start ? [0, 0, 1] : 0,
                    }}
                    transition={{
                      // type: 'just',
                      ease: 'linear',
                      // type: 'spring',
                      // stiffness: 1,
                      duration: isForceFinished
                        ? 0
                        : start
                          ? animationDuration
                          : 0,
                      times: isForceFinished
                        ? undefined
                        : start
                          ? [0, 0.99, 1]
                          : 0,
                    }}
                    className={cn(
                      'w-[50px] flex items-center justify-center',
                      place <= 3 ? 'font-bold text-4xl' : 'text-3xl',
                    )}
                    style={{
                      height: rowHeight,
                      minHeight: rowHeight,
                    }}
                  >
                    {/* <Image
                      height={30}
                      width={30}
                      src={`/img/medals/${place}.svg`}
                    /> */}
                    {gameTeamsWithTeams[index]?.outOfCompetition ? '—' : place}
                  </motion.div>
                )
                // return <div className="min-h-[50px]" />
              })}
            </div>
            {gameTeamsWithTeams.map(({ team }, index) => {
              const finalStep =
                preparedTeamsAnimateSteps[index][
                  preparedTeamsAnimateSteps[index].length - 1
                ] * 1.01
              const carTimelineTimes = (() => {
                const rawTimes = [
                  0,
                  ...preparedTeamsAnimateSteps[index],
                  finalStep > 1 ? 1 : finalStep,
                ]
                const normalized = []
                let prev = 0

                rawTimes.forEach((raw, pointIndex) => {
                  let value = Number.isFinite(raw) ? raw : 0
                  if (value < 0) value = 0
                  if (value > 1) value = 1

                  if (pointIndex === 0) {
                    normalized.push(0)
                    prev = 0
                    return
                  }

                  if (value <= prev) {
                    value = Math.min(1, prev + 0.0001)
                  }

                  normalized.push(value)
                  prev = value
                })

                return normalized
              })()
              const speedTonePoints = Array.isArray(teamSpeedTonePoints[index])
                ? teamSpeedTonePoints[index]
                : []
              const speedScalePoints = speedTonePoints.map((tone) =>
                tone === 'blaze' ? 1.08 : tone === 'fast' ? 1.04 : 1,
              )
              const flameOpacityPoints = speedTonePoints.map((tone) =>
                tone === 'blaze' ? 1 : 0,
              )

              if (!start) {
                return (
                  <div
                    key={'car-static-' + index}
                    className="z-10 flex items-center"
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: rowHeight * index + tableTitleHeight + 2,
                    }}
                  >
                    <Car
                      name={team?.name}
                      color={
                        isDarkTheme
                          ? CYBER_CAR_COLORS[index % CYBER_CAR_COLORS.length]
                          : PASTEL_COLORS[index]
                      }
                      skin={team?.carSkin}
                      rowHeight={rowHeight}
                      isDarkTheme={isDarkTheme}
                    />
                  </div>
                )
              }

              return (
                <motion.div
                  key={'car' + index}
                  className="z-10 flex items-center"
                  initial={{ x: 0 }}
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: rowHeight * index + tableTitleHeight + 2,
                  }}
                  animate={{
                    x: isForceFinished
                      ? animateSteps[animateSteps.length - 1]
                      : start
                        ? animateSteps
                        : 0,
                    scale: isForceFinished
                      ? 1
                      : start && speedScalePoints.length > 0
                        ? speedScalePoints
                        : 1,
                  }}
                  transition={{
                    // type: 'just',
                    ease: 'linear',
                    // type: 'spring',
                    // stiffness: 1,
                    duration: isForceFinished
                      ? 0
                      : start
                        ? animationDuration
                        : 0,
                    times: isForceFinished
                      ? undefined
                      : start
                        ? carTimelineTimes
                        : 0,
                  }}
                >
                  <div className="relative flex items-center">
                    <motion.span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-[94px] top-1/2 -z-10 block h-4 w-8 -translate-y-1/2 rounded-full bg-gradient-to-r from-amber-300/0 via-orange-500/80 to-rose-500/0 blur-[1.4px]"
                      animate={{
                        opacity: isForceFinished
                          ? 0
                          : start && flameOpacityPoints.length > 0
                            ? flameOpacityPoints
                            : 0,
                        scaleX: isForceFinished
                          ? 0.85
                          : start && flameOpacityPoints.length > 0
                            ? flameOpacityPoints.map((opacity) =>
                                opacity > 0 ? 1.35 : 0.85,
                              )
                            : 0.85,
                      }}
                      transition={{
                        ease: 'linear',
                        duration: isForceFinished
                          ? 0
                          : start
                            ? animationDuration
                            : 0,
                        times: isForceFinished
                          ? undefined
                          : start
                            ? carTimelineTimes
                            : 0,
                      }}
                    />
                    <Car
                      name={team?.name}
                      color={
                        isDarkTheme
                          ? CYBER_CAR_COLORS[index % CYBER_CAR_COLORS.length]
                          : PASTEL_COLORS[index]
                      }
                      skin={team?.carSkin}
                      rowHeight={rowHeight}
                      isDarkTheme={isDarkTheme}
                    />
                  </div>
                </motion.div>
              )
            })}
          </div>
        </div>
      </div>
      {prequelSummaryTeams.length > 0 ? (
        <div className="relative z-50 max-w-6xl px-4 pb-10 mx-auto mt-6">
          <div className="rounded-3xl border border-slate-300/70 bg-white/85 p-5 shadow-[0_10px_26px_rgba(2,8,23,0.14)] dark:border-[#00D1FF]/32 dark:bg-[#060d20]/92 dark:shadow-[0_0_0_1px_rgba(0,209,255,0.14),0_0_26px_rgba(0,209,255,0.12),0_22px_42px_rgba(0,0,0,0.55)]">
            <div className="mb-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Приквел
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Отдельные корректировки и story-эффекты, полученные командами до
                старта игры.
              </p>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              {prequelSummaryTeams.map(
                ({ teamId, teamName, outOfCompetition, prequel }) => (
                  <section
                    key={`prequel-${teamId || teamName}`}
                    className="p-4 border rounded-2xl border-slate-300/70 bg-slate-50/85 dark:border-cyan-500/20 dark:bg-slate-900/45"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {teamName}
                      </h3>
                      {outOfCompetition ? (
                        <span className="inline-flex items-center rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                          Вне зачёта
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap gap-2 mt-3 text-xs">
                      {Number(prequel?.bonusValue) > 0 ? (
                        <span className="inline-flex items-center rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/10 dark:text-emerald-200">
                          Бонус:{' '}
                          {formatPrequelValue(prequel?.bonusValue, game.type)}
                        </span>
                      ) : null}
                      {Number(prequel?.penaltyValue) > 0 ? (
                        <span className="inline-flex items-center rounded-full border border-rose-300 bg-rose-50 px-2.5 py-1 font-medium text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/10 dark:text-rose-200">
                          Штрафные коды:{' '}
                          {formatPrequelValue(prequel?.penaltyValue, game.type)}
                        </span>
                      ) : null}
                      {Number(prequel?.wrongPenaltyValue) > 0 ? (
                        <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 font-medium text-amber-700 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200">
                          Лимит ошибок:{' '}
                          {formatPrequelValue(
                            prequel?.wrongPenaltyValue,
                            game.type,
                          )}
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-4 space-y-3 text-sm">
                      {Array.isArray(prequel?.bonusItems) &&
                      prequel.bonusItems.length > 0 ? (
                        <div>
                          <p className="mb-1 text-xs font-semibold tracking-wide uppercase text-slate-500 dark:text-slate-400">
                            Бонусные коды
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {prequel.bonusItems.map((item, index) => (
                              <span
                                key={`bonus-${item.code || index}`}
                                className="inline-flex items-center px-2 py-1 border rounded-full border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/10 dark:text-emerald-200"
                                title={item.description || undefined}
                              >
                                {item.code || 'Бонус'}: -
                                {formatPrequelValue(item.value, game.type)}
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {Array.isArray(prequel?.penaltyItems) &&
                      prequel.penaltyItems.length > 0 ? (
                        <div>
                          <p className="mb-1 text-xs font-semibold tracking-wide uppercase text-slate-500 dark:text-slate-400">
                            Штрафные коды
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {prequel.penaltyItems.map((item, index) => (
                              <span
                                key={`penalty-${item.code || index}`}
                                className="inline-flex items-center px-2 py-1 border rounded-full border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/10 dark:text-rose-200"
                                title={item.description || undefined}
                              >
                                {item.code || 'Штраф'}: +
                                {formatPrequelValue(item.value, game.type)}
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {Array.isArray(prequel?.wrongLimitPenaltyItems) &&
                      prequel.wrongLimitPenaltyItems.length > 0 ? (
                        <div>
                          <p className="mb-1 text-xs font-semibold tracking-wide uppercase text-slate-500 dark:text-slate-400">
                            Штрафы за лимит неверных кодов
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {prequel.wrongLimitPenaltyItems.map(
                              (item, index) => (
                                <span
                                  key={`wrong-limit-${index}`}
                                  className="inline-flex items-center px-2 py-1 border rounded-full border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200"
                                  title={item.description || undefined}
                                >
                                  +{formatPrequelValue(item.value, game.type)}
                                </span>
                              ),
                            )}
                          </div>
                        </div>
                      ) : null}

                      {Array.isArray(prequel?.storyEffects) &&
                      prequel.storyEffects.length > 0 ? (
                        <div>
                          <p className="mb-1 text-xs font-semibold tracking-wide uppercase text-slate-500 dark:text-slate-400">
                            Story-эффекты
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {prequel.storyEffects.map((effect, index) => (
                              <span
                                key={`effect-${effect.type || 'story'}-${index}`}
                                className="inline-flex items-center px-2 py-1 border rounded-full border-violet-300 bg-violet-50 text-violet-700 dark:border-violet-500/35 dark:bg-violet-500/10 dark:text-violet-200"
                              >
                                {getPrequelStoryEffectLabel(effect)}
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </section>
                ),
              )}
            </div>
          </div>
        </div>
      ) : null}
      <div
        className="absolute top-0 bottom-0 w-full bg-repeat opacity-20 dark:opacity-18"
        style={{
          background: 'url("/img/asfalt.jpg")',
          backgroundSize: '10%',
          // backgroundColor: '#000000',
          // backgroundOpacity: 2,
          // filter: 'alpha(opacity=60)',
        }}
      />
    </div>
  )
}

export function ResultPageContent({ gameId, location }) {
  const [game, setGame] = useState()
  const [isDarkTheme, setIsDarkTheme] = useState(false)

  const applyTheme = (theme) => {
    if (typeof document === 'undefined') {
      return
    }

    const root = document.documentElement
    const isDark = theme === 'dark'
    root.setAttribute('data-theme', isDark ? 'dark' : 'light')
    root.classList.toggle('dark', isDark)
    root.style.colorScheme = isDark ? 'dark' : 'light'
  }

  useEffect(() => {
    const getGameEffect = async (gameId) => {
      const game = await getData('/api/' + location + '/games/' + gameId)
      setGame(game.data)
    }
    if (gameId && location) getGameEffect(gameId)
  }, [gameId, location])

  useEffect(() => {
    if (typeof document === 'undefined') {
      return
    }

    const root = document.documentElement
    const isDark =
      root.getAttribute('data-theme') === 'dark' ||
      root.classList.contains('dark')
    setIsDarkTheme(isDark)
  }, [])

  const handleToggleTheme = () => {
    const nextIsDarkTheme = !isDarkTheme
    const nextTheme = nextIsDarkTheme ? 'dark' : 'light'
    setIsDarkTheme(nextIsDarkTheme)
    applyTheme(nextTheme)

    if (typeof window !== 'undefined') {
      window.localStorage.setItem('cabinet-theme', nextTheme)
    }
  }

  return (
    <>
      <div className="fixed left-3 top-3 z-[120] md:left-5 md:top-5">
        <Link
          href="/cabinet"
          className="inline-flex items-center justify-center rounded-xl border border-cyan-300 bg-cyan-50 px-3 py-1.5 text-xs font-semibold text-cyan-700 transition hover:bg-cyan-100 dark:border-cyan-500/40 dark:bg-cyan-500/10 dark:text-cyan-200 dark:hover:bg-cyan-500/20"
        >
          Вернуться в кабинет
        </Link>
      </div>
      <div className="fixed right-3 top-3 z-[120] md:right-5 md:top-5">
        <button
          type="button"
          onClick={handleToggleTheme}
          className="inline-flex items-center justify-center rounded-xl border border-cyan-300 bg-cyan-50 px-3 py-1.5 text-xs font-semibold text-cyan-700 transition hover:bg-cyan-100 dark:border-cyan-500/40 dark:bg-cyan-500/10 dark:text-cyan-200 dark:hover:bg-cyan-500/20"
        >
          {isDarkTheme ? 'Светлая тема' : 'Тёмная тема'}
        </button>
      </div>
      {game?.stageId && game.stageResultPublished && game.result && (
        <div className="mx-auto mt-16 max-w-3xl px-4 text-center">
          <Link className="font-semibold text-cyan-700 underline underline-offset-2 dark:text-cyan-300" href={`/${location}/game/stage-result/${game.stageId}`}>
            Общий зачёт этапа
          </Link>
        </div>
      )}
      {/* <StateLoader {...props}>
        <Header /> */}
      {game && !game.result ? (
        <p className="mx-auto mt-24 max-w-xl px-4 text-center text-slate-600 dark:text-slate-300">
          {game.hideResult
            ? 'Просмотр результатов отключён в настройках игры.'
            : game.stageId && !game.stageResultPublished
              ? 'Результаты будут доступны после публикации общего зачёта этапа.'
              : game.showResultAudience === 'participants'
                ? 'Результаты доступны только участникам игры. Войдите в аккаунт участника.'
                : 'Результаты игры ещё не сформированы.'}
        </p>
      ) : game ? (
        <>
          {game?.type === 'story' ||
          game?.result?.computed?.summary?.scoringMode === 'story' ? (
            <StoryGameBlock game={game} />
          ) : (
            <GameBlock game={game} isDarkTheme={isDarkTheme} />
          )}
        </>
      ) : null}
      {/* </StateLoader> */}
    </>
  )
}

function ResultPage({ params }) {
  const { id: gameId, location } = use(params)

  return <ResultPageContent gameId={gameId} location={location} />
}

ResultPageContent.propTypes = {
  gameId: PropTypes.string.isRequired,
  location: PropTypes.string.isRequired,
}

ResultPage.propTypes = {
  params: PropTypes.shape({
    then: PropTypes.func.isRequired,
  }).isRequired,
}

export default ResultPage

// export const getStaticPaths = async () => {
//   console.log('getStaticPaths fetching...')
//   const courses = await fetchingCourses(null, 'http://localhost:3000')
//   const chapters = await fetchingChapters(null, 'http://localhost:3000')
//   const lectures = await fetchingLectures(null, 'http://localhost:3000')

//   let paths = []
//   courses.forEach((course) => {
//     const courseChapters = chapters.filter(
//       (chapter) => chapter.courseId === course._id
//     )
//     courseChapters.forEach((chapter) => {
//       const chapterLectures = lectures.filter(
//         (lecture) => lecture.chapterId === chapter._id
//       )
//       chapterLectures.forEach((lecture) =>
//         paths.push(`/course/${course._id}/${lecture._id}`)
//       )
//     })
//   })

//   console.log('paths', paths)

//   return {
//     paths,
//     fallback: true,
//   }
// }
TimeResult.propTypes = { variantTitle: PropTypes.string, itemEffects: PropTypes.arrayOf(PropTypes.shape({ key: PropTypes.string, title: PropTypes.string, description: PropTypes.string })) }
