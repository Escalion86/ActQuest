'use client'

import PropTypes from 'prop-types'

import RichTaskContentView from '@components/game/RichTaskContentView'
import getNoun from '@helpers/getNoun'

const normalizeClues = (value) =>
  (Array.isArray(value) ? value : [])
    .map((clue, index) => ({
      index: Number.isFinite(Number(clue?.index)) ? Number(clue.index) : index,
      label: String(clue?.label || '').trim() || `Подсказка ${index + 1}`,
      html: String(clue?.html || ''),
      text: String(clue?.text || ''),
    }))
    .filter((clue) => Boolean(clue.html || clue.text))

const normalizeTaskMeta = (value) => {
  if (!value || typeof value !== 'object') {
    return null
  }

  const mainCodesCount = Number(value.mainCodesCount)
  const requiredCodesCount = Number(value.requiredCodesCount)
  const bonusCodesCount = Number(value.bonusCodesCount)
  const penaltyCodesCount = Number(value.penaltyCodesCount)

  return {
    mainCodesCount: Number.isFinite(mainCodesCount) ? Math.max(0, mainCodesCount) : 0,
    requiredCodesCount:
      Number.isFinite(requiredCodesCount) && requiredCodesCount > 0
        ? requiredCodesCount
        : null,
    bonusCodesCount:
      Number.isFinite(bonusCodesCount) ? Math.max(0, bonusCodesCount) : 0,
    penaltyCodesCount:
      Number.isFinite(penaltyCodesCount) ? Math.max(0, penaltyCodesCount) : 0,
  }
}

const TaskDisplayWithClues = ({
  taskTheme = 'cyberpunk-dark',
  taskHtml,
  taskText,
  clues,
  directoryBase,
  taskClassName,
  taskTextClassName,
  cluesWrapperClassName,
  clueCardClassName,
  clueTitleClassName,
  clueContentClassName,
  clueContentTextClassName,
  taskMeta,
  metaWrapperClassName,
  metaTextClassName,
}) => {
  const normalizedClues = normalizeClues(clues)
  const normalizedMeta = normalizeTaskMeta(taskMeta)
  const isTechnicalTask = taskMeta?.type === 'technical'
  const shouldShowReducedRequiredCodes =
    normalizedMeta?.requiredCodesCount &&
    normalizedMeta.requiredCodesCount < normalizedMeta.mainCodesCount
  const { bonusCodesCount = 0, penaltyCodesCount = 0 } = normalizedMeta ?? {}
  const shouldShowCodeMeta =
    normalizedMeta && (!isTechnicalTask || bonusCodesCount > 0 || penaltyCodesCount > 0)

  return (
    <>
      <RichTaskContentView
        taskTheme={taskTheme}
        html={String(taskHtml || '')}
        text={String(taskText || '')}
        className={taskClassName}
        textClassName={taskTextClassName}
        directory={`${directoryBase}/task`}
      />

      {normalizedClues.length > 0 ? (
        <div className={cluesWrapperClassName}>
          {normalizedClues.map((clue, clueIndex) => (
            <div
              key={`task-clue-${clue.index}-${clueIndex}`}
              className={clueCardClassName}
            >
              <h3 className={clueTitleClassName}>{clue.label}:</h3>
              <RichTaskContentView
                taskTheme={taskTheme}
                html={clue.html}
                text={clue.text}
                className={clueContentClassName}
                textClassName={clueContentTextClassName}
                directory={`${directoryBase}/clues/${String(clue.index)}`}
              />
            </div>
          ))}
        </div>
      ) : null}

      {shouldShowCodeMeta ? (
        <div className={metaWrapperClassName}>
          {isTechnicalTask ? (
            <>
              {bonusCodesCount > 0 ? (
                <p className={metaTextClassName}>
                  {getNoun(bonusCodesCount, 'бонусный код', 'бонусных кода', 'бонусных кодов')}
                </p>
              ) : null}
              {penaltyCodesCount > 0 ? (
                <p className={metaTextClassName}>
                  {getNoun(penaltyCodesCount, 'штрафной код', 'штрафных кода', 'штрафных кодов')}
                </p>
              ) : null}
            </>
          ) : (
            <p className={metaTextClassName}>
              Кодов на локации: {normalizedMeta.mainCodesCount}
              {bonusCodesCount > 0
                ? ` + ${getNoun(bonusCodesCount, 'бонусный', 'бонусных', 'бонусных')}`
                : null}
              {penaltyCodesCount > 0
                ? ` + ${getNoun(penaltyCodesCount, 'штрафной', 'штрафных', 'штрафных')}`
                : null}
            </p>
          )}
          {!isTechnicalTask && shouldShowReducedRequiredCodes ? (
            <p className={metaTextClassName}>
              Для выполнения задания достаточно ввести кодов:{' '}
              {normalizedMeta.requiredCodesCount}
            </p>
          ) : null}
          {!isTechnicalTask && bonusCodesCount > 0 ? (
            <p className={metaTextClassName}>
              <em>Бонусные коды работают до ввода основных кодов!</em>
            </p>
          ) : null}
        </div>
      ) : null}
    </>
  )
}

TaskDisplayWithClues.propTypes = {
  taskTheme: PropTypes.string,
  taskHtml: PropTypes.string,
  taskText: PropTypes.string,
  clues: PropTypes.arrayOf(
    PropTypes.shape({
      index: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
      label: PropTypes.string,
      html: PropTypes.string,
      text: PropTypes.string,
    }),
  ),
  directoryBase: PropTypes.string,
  taskClassName: PropTypes.string,
  taskTextClassName: PropTypes.string,
  cluesWrapperClassName: PropTypes.string,
  clueCardClassName: PropTypes.string,
  clueTitleClassName: PropTypes.string,
  clueContentClassName: PropTypes.string,
  clueContentTextClassName: PropTypes.string,
  taskMeta: PropTypes.shape({
    type: PropTypes.string,
    mainCodesCount: PropTypes.number,
    requiredCodesCount: PropTypes.number,
    bonusCodesCount: PropTypes.number,
    penaltyCodesCount: PropTypes.number,
  }),
  metaWrapperClassName: PropTypes.string,
  metaTextClassName: PropTypes.string,
}

TaskDisplayWithClues.defaultProps = {
  taskHtml: '',
  taskText: '',
  clues: [],
  directoryBase: 'games/shared',
  taskClassName: 'text-base leading-relaxed text-gray-700 dark:text-slate-200',
  taskTextClassName:
    'text-base leading-relaxed text-gray-700 dark:text-slate-200',
  cluesWrapperClassName: 'mt-4 space-y-4',
  clueCardClassName:
    'rounded-2xl border border-cyan-300/70 bg-cyan-50/80 p-4 dark:border-cyan-500/40 dark:bg-cyan-500/10',
  clueTitleClassName:
    'text-sm font-semibold text-cyan-900 dark:text-cyan-100',
  clueContentClassName:
    'mt-2 text-base leading-relaxed text-gray-700 dark:text-slate-200',
  clueContentTextClassName:
    'mt-2 text-base leading-relaxed text-gray-700 dark:text-slate-200',
  taskMeta: null,
  metaWrapperClassName: 'mt-4 space-y-2',
  metaTextClassName:
    'text-base font-semibold leading-relaxed text-gray-700 dark:text-slate-200',
}

export default TaskDisplayWithClues
