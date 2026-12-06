import { normalizeClassicCode } from '../helpers/classicGameRules.js'

const findCode = (entries, code) =>
  Array.isArray(entries)
    ? entries.find((entry) => normalizeClassicCode(entry?.code) === code)
    : undefined

// Оба движка вызывают проверку под блокировкой команды и вместе сохраняют начисление и ввод.
const getGameCodeRedemption = ({ game, gameTeam, code, taskIndex, now = new Date() }) => {
  if (game?.type !== 'classic' || !code) return null

  const bonus = findCode(game.gameCodes?.bonusCodes, code)
  const category = bonus ? 'bonus' : 'penalty'
  const entry = bonus || findCode(game.gameCodes?.penaltyCodes, code)
  if (!entry?.key) return null

  const seconds = Number(entry[category])
  if (!Number.isSafeInteger(seconds) || seconds < 0) return null

  const label = category === 'bonus' ? 'Бонусный код игры' : 'Штрафной код игры'
  if (gameTeam.timeAddings?.some((adding) => adding.source === 'game_code' && adding.id === entry.key)) {
    return { message: `${label} уже засчитан.` }
  }

  return {
    message: `${label} принят.`,
    timeAdding: {
      id: entry.key,
      name: entry.description || '',
      time: category === 'bonus' ? -seconds : seconds,
      taskIndex,
      source: 'game_code',
      scope: 'total_adjustment',
      createdAt: now,
    },
    codeAttempt: { taskIndex, code, category, status: 'accepted', source: 'web', scope: 'game', createdAt: now },
  }
}

export default getGameCodeRedemption
