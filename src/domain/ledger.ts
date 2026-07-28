// Tagesaufgaben abhaken und abwählen, inklusive 40er-Deckel (§3.2, §3.3, §6.1–6.3).

import { toAppDate } from './appDay'
import { POINT_CAP, TASK_POINTS } from './rules'
import { balance, getDay, isFreeDay } from './selectors'
import {
  ALLOWED,
  blocked,
  fail,
  succeed,
  type AppState,
  type Availability,
  type Result,
  type TaskId,
} from './types'

/**
 * Abhaken von steps_10k zieht steps_6k mit (§6.3). Die Reihenfolge zählt:
 * am Deckel bekommt die Basisstufe die verbleibenden Punkte zuerst.
 */
function cascadeForCheck(state: AppState, appDate: string, taskId: TaskId): TaskId[] {
  if (taskId === 'steps_10k' && !getDay(state, appDate).tasks.steps_6k) {
    return ['steps_6k', 'steps_10k']
  }
  return [taskId]
}

/** Abwählen von steps_6k nimmt den Bonus mit (§6.3). */
function cascadeForUncheck(state: AppState, appDate: string, taskId: TaskId): TaskId[] {
  if (taskId === 'steps_6k' && getDay(state, appDate).tasks.steps_10k) {
    return ['steps_10k', 'steps_6k']
  }
  return [taskId]
}

export function canCheckTask(state: AppState, taskId: TaskId, now: Date): Availability {
  const appDate = toAppDate(now)
  const day = getDay(state, appDate)

  if (isFreeDay(state, appDate)) {
    return blocked('free_day', 'Heute ist regelfrei – keine Aufgaben, keine Punkte.')
  }
  if (taskId === 'night_meal_list' && day.nightMealLocked) {
    return blocked('night_meal_locked', 'Entfällt heute – freie Nachtmahlzeit eingelöst.')
  }
  if (day.tasks[taskId]) {
    return blocked('already_checked', 'Schon abgehakt.')
  }
  return ALLOWED
}

export function checkTask(state: AppState, taskId: TaskId, now: Date): Result<AppState> {
  const gate = canCheckTask(state, taskId, now)
  if (!gate.allowed) return fail(gate)

  const appDate = toAppDate(now)
  const next = structuredClone(state)
  const day = (next.days[appDate] ??= { appDate, tasks: {}, freeDay: false, nightMealLocked: false })
  const checkedAt = now.toISOString()

  for (const id of cascadeForCheck(state, appDate, taskId)) {
    if (day.tasks[id]) continue
    // Deckel greift beim Verdienen und wird im Eintrag eingefroren (§6.1).
    const room = Math.max(0, POINT_CAP - balance(next))
    const value = TASK_POINTS[id]
    const credited = Math.min(value, room)
    day.tasks[id] = { checkedAt, pointsCredited: credited, pointsExpired: value - credited }
  }

  return succeed(next)
}

export function canUncheckTask(state: AppState, taskId: TaskId, now: Date): Availability {
  const appDate = toAppDate(now)
  const day = getDay(state, appDate)

  if (!day.tasks[taskId]) {
    return blocked('not_checked', 'Nicht abgehakt.')
  }

  let refund = 0
  for (const id of cascadeForUncheck(state, appDate, taskId)) {
    refund += day.tasks[id]?.pointsCredited ?? 0
  }
  // §6.2: Abwählen darf den Kontostand nicht unter null drücken.
  if (balance(state) - refund < 0) {
    return blocked('spent_points', 'Du hast diese Punkte heute schon eingelöst.')
  }
  return ALLOWED
}

export function uncheckTask(state: AppState, taskId: TaskId, now: Date): Result<AppState> {
  const gate = canUncheckTask(state, taskId, now)
  if (!gate.allowed) return fail(gate)

  const appDate = toAppDate(now)
  const next = structuredClone(state)
  const day = next.days[appDate]
  if (!day) return fail(blocked('not_checked', 'Nicht abgehakt.'))

  for (const id of cascadeForUncheck(state, appDate, taskId)) {
    delete day.tasks[id]
  }

  return succeed(next)
}

export function toggleTask(state: AppState, taskId: TaskId, now: Date): Result<AppState> {
  const checked = Boolean(getDay(state, toAppDate(now)).tasks[taskId])
  return checked ? uncheckTask(state, taskId, now) : checkTask(state, taskId, now)
}
