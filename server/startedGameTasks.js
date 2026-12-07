import { toStringId } from '../helpers/idAndDate.js'
import { taskHasProgress } from '../helpers/taskDistribution.js'

export const gameTeamTaskProgressFields = {
  startTime: 1,
  endTime: 1,
  findedCodes: 1,
  wrongCodes: 1,
  findedBonusCodes: 1,
  findedPenaltyCodes: 1,
  'photos.photos': 1,
  taskFailures: 1,
  taskSequence: 1,
}

const getTaskId = (task) => toStringId(task?._id)?.toLowerCase()

export const getStartedGameTaskIds = (tasks, teams) =>
  (tasks || []).flatMap((task, index) => {
    const taskId = getTaskId(task)
    return taskId && teams.some((team) => taskHasProgress(team, index))
      ? [taskId]
      : []
  })

export const movesStartedGameTask = (previousTasks, nextTasks, teams) => {
  const startedTaskIds = new Set(getStartedGameTaskIds(previousTasks, teams))
  return (
    previousTasks.some((task, index) => {
      const taskId = getTaskId(task)
      return startedTaskIds.has(taskId) && getTaskId(nextTasks[index]) !== taskId
    }) || nextTasks.filter((task) => startedTaskIds.has(getTaskId(task))).length > startedTaskIds.size
  )
}
