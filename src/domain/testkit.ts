// Hilfen für die Domänen-Tests. Kein Produktionscode.

import { expect } from 'vitest'
import { addDays } from './appDay'
import { checkTask } from './ledger'
import { TASK_POINTS } from './rules'
import { createInitialState } from './state'
import type { AppState, BlockCode, Day, Result, TaskId } from './types'

/** Lokale Zeit aus "YYYY-MM-DD HH:mm". Die Suite läuft mit TZ=Europe/Berlin. */
export function at(spec: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(spec)
  if (!m) throw new Error(`Ungültige Zeitangabe: ${spec}`)
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), 0, 0)
}

export function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`Erwartet: ok. Bekommen: ${result.code} – ${result.reason}`)
  return result.value
}

export function expectBlocked<T>(result: Result<T>, code: BlockCode): void {
  expect(result.ok, `Erwartet blockiert mit "${code}", aber es klappte`).toBe(false)
  if (!result.ok) expect(result.code).toBe(code)
}

export function fresh(): AppState {
  return createInitialState()
}

export function earn(state: AppState, now: Date, ...tasks: TaskId[]): AppState {
  return tasks.reduce((s, task) => unwrap(checkTask(s, task, now)), state)
}

/** Aufgabenkombinationen für 1 bis 6 Tagespunkte. */
const COMBOS: Record<number, readonly TaskId[]> = {
  1: ['steps_6k'],
  2: ['workout'],
  3: ['steps_6k', 'workout'],
  4: ['steps_6k', 'anchor_meal', 'workout'],
  5: ['steps_6k', 'anchor_meal', 'night_meal_list', 'workout'],
  6: ['steps_6k', 'anchor_meal', 'night_meal_list', 'workout', 'steps_10k'],
}

/**
 * Legt vergangene Tage mit genau `points` gutgeschriebenen Punkten an, um einen
 * Kontostand herzustellen, ohne jeden Test mit Vorgeschichte zu füllen.
 */
export function seedBalance(state: AppState, points: number, before: string): AppState {
  const next = structuredClone(state)
  let remaining = points
  let date = before

  while (remaining > 0) {
    date = addDays(date, -1)
    if (next.days[date]) {
      throw new Error(`seedBalance würde ${date} überschreiben – wähle einen früheren Anker.`)
    }
    const chunk = Math.min(6, remaining)
    const day: Day = { appDate: date, tasks: {}, freeDay: false, nightMealLocked: false }
    for (const id of COMBOS[chunk] ?? []) {
      day.tasks[id] = {
        checkedAt: `${date}T12:00:00.000Z`,
        pointsCredited: TASK_POINTS[id],
        pointsExpired: 0,
      }
    }
    next.days[date] = day
    remaining -= chunk
  }

  return next
}
