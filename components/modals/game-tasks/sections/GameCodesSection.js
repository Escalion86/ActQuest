import PropTypes from 'prop-types'

import CabinetButton from '@components/cabinet/CabinetButton'
import CabinetDurationField from '@components/cabinet/CabinetDurationField'
import CabinetInputField from '@components/cabinet/CabinetInputField'
import ModalSection from '@components/modals/ModalSection'
import { normalizeClassicCode } from '@helpers/classicGameRules'
import { getGameCodesConflicts } from '@helpers/gameCodes'

const codeGroups = [
  {
    field: 'bonusCodes',
    valueField: 'bonus',
    title: 'Бонусные коды',
    addLabel: 'Добавить бонусный код',
    durationLabel: 'Бонус',
  },
  {
    field: 'penaltyCodes',
    valueField: 'penalty',
    title: 'Штрафные коды',
    addLabel: 'Добавить штрафной код',
    durationLabel: 'Штраф',
  },
]

const codeShape = {
  key: PropTypes.string.isRequired,
  code: PropTypes.string.isRequired,
  description: PropTypes.string.isRequired,
}

export const gameCodesShape = PropTypes.shape({
  bonusCodes: PropTypes.arrayOf(
    PropTypes.shape({ ...codeShape, bonus: PropTypes.number.isRequired }),
  ),
  penaltyCodes: PropTypes.arrayOf(
    PropTypes.shape({ ...codeShape, penalty: PropTypes.number.isRequired }),
  ),
})

const GameCodesSection = ({ gameCodes, tasks, classicTriggers, locked, disabled, updateSelectedGame }) => {
  const canEdit = !locked && !disabled
  const conflicts = getGameCodesConflicts({ tasks, gameCodes, classicTriggers })

  const updateCodes = (field, update) => {
    updateSelectedGame((game) => ({
      gameCodes: {
        ...game.gameCodes,
        [field]: update(game.gameCodes?.[field] ?? []),
      },
    }))
  }

  return (
    <ModalSection>
      <div className="space-y-1">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
          Коды всей игры
        </h3>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Команда может ввести код на любом активном задании. Каждый код
          засчитывается команде один раз и меняет итоговое время.
        </p>
        {locked && (
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Редактирование кодов доступно до запуска игры.
          </p>
        )}
      </div>

      {codeGroups.map(({ field, valueField, title, addLabel, durationLabel }) => (
        <div key={field} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-700 dark:text-white">
              {title}
            </h4>
            {canEdit && (
              <CabinetButton
                variant="secondary"
                size="sm"
                onClick={() => {
                  const key = crypto.randomUUID()
                  updateCodes(field, (items) => [
                    ...items,
                    { key, code: '', [valueField]: 0, description: '' },
                  ])
                }}
              >
                {addLabel}
              </CabinetButton>
            )}
          </div>
          {gameCodes?.[field]?.length ? (
            <ul className="space-y-3">
              {gameCodes[field].map((item) => {
                const id = `game-code-${field}-${item.key}`
                const conflict = conflicts.get(normalizeClassicCode(item.code))
                const conflictId = conflict ? `${id}-conflict` : undefined
                const updateItem = (patch) =>
                  updateCodes(field, (items) =>
                    items.map((entry) =>
                      entry.key === item.key ? { ...entry, ...patch } : entry,
                    ),
                  )

                return (
                  <li
                    key={item.key}
                    className={`space-y-3 rounded-xl border bg-slate-50 p-3 dark:bg-slate-800/60 ${
                      conflict ? 'border-red-500 dark:border-red-400' : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                      <div>
                        <CabinetInputField
                          id={`${id}-value`}
                          label="Код"
                          value={item.code}
                          disabled={!canEdit}
                          invalid={Boolean(conflict)}
                          describedBy={conflictId}
                          onChange={(event) => updateItem({ code: event.target.value })}
                        />
                        <ul
                          id={`${id}-conflict`}
                          aria-live="polite"
                          className="space-y-1 text-sm font-medium text-red-700 empty:m-0 dark:text-red-300"
                        >
                          {conflict?.map((message) => <li key={message} className="mt-2">{message}</li>)}
                        </ul>
                      </div>
                      <CabinetDurationField
                        id={`${id}-duration`}
                        label={durationLabel}
                        valueSeconds={item[valueField]}
                        disabled={!canEdit}
                        onChangeSeconds={(seconds) => updateItem({ [valueField]: seconds })}
                      />
                    </div>
                    <CabinetInputField
                      id={`${id}-description`}
                      label="Комментарий в результатах"
                      value={item.description}
                      disabled={!canEdit}
                      onChange={(event) => updateItem({ description: event.target.value })}
                    />
                    {canEdit && (
                      <CabinetButton
                        variant="secondary"
                        tone="danger"
                        size="sm"
                        onClick={() => updateCodes(field, (items) =>
                          items.filter((entry) => entry.key !== item.key),
                        )}
                      >
                        Удалить код {item.code.trim()}
                      </CabinetButton>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-300">
              Коды не добавлены.
            </p>
          )}
        </div>
      ))}
    </ModalSection>
  )
}

GameCodesSection.propTypes = {
  gameCodes: gameCodesShape,
  tasks: PropTypes.array,
  classicTriggers: PropTypes.array,
  locked: PropTypes.bool.isRequired,
  disabled: PropTypes.bool.isRequired,
  updateSelectedGame: PropTypes.func.isRequired,
}

export default GameCodesSection
