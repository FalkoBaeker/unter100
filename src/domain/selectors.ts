// Reine Lesezugriffe auf den AppState. Keine Mutation, keine Zeitquelle.

import { isBetween, weekStartOf } from './appDay'
import { POINT_CAP, TASK_ORDER, WORKOUTS_PER_WEEK_TARGET } from './rules'
import type { AppState, Day, Redemption, Settings, Tier, WeightEntry } from './types'

export function emptyDay(appDate: string): Day {
  return { appDate, tasks: {}, freeDay: false, nightMealLocked: false }
}

export function getDay(state: AppState, appDate: string): Day {
  return state.days[appDate] ?? emptyDay(appDate)
}

export function isVacation(settings: Settings, appDate: string): boolean {
  const { vacationFrom, vacationTo } = settings
  if (!vacationFrom || !vacationTo) return false
  return isBetween(appDate, vacationFrom, vacationTo)
}

/** Regelfrei ist ein Tag entweder per Markierung oder durch den Urlaubsmodus (§3.5). */
export function isFreeDay(state: AppState, appDate: string): boolean {
  return getDay(state, appDate).freeDay || isVacation(state.settings, appDate)
}

export function creditedOn(state: AppState, appDate: string): number {
  return sumTasks(getDay(state, appDate), (t) => t.pointsCredited)
}

export function expiredOn(state: AppState, appDate: string): number {
  return sumTasks(getDay(state, appDate), (t) => t.pointsExpired)
}

function sumTasks(day: Day, pick: (t: { pointsCredited: number; pointsExpired: number }) => number): number {
  let total = 0
  for (const id of TASK_ORDER) {
    const entry = day.tasks[id]
    if (entry) total += pick(entry)
  }
  return total
}

export function totalCredited(state: AppState): number {
  let total = 0
  for (const appDate of Object.keys(state.days)) total += creditedOn(state, appDate)
  return total
}

/** Aktive Einlösungen – zurückgenommene zählen nirgends mehr (§6.6). */
export function activeRedemptions(state: AppState): Redemption[] {
  return state.redemptions.filter((r) => !r.undoneAt)
}

export function totalSpent(state: AppState): number {
  return activeRedemptions(state).reduce((sum, r) => sum + r.cost, 0)
}

/**
 * Kontostand = verdient minus ausgegeben, immer frisch gerechnet (§5).
 * Nie separat gespeichert, damit nichts auseinanderlaufen kann.
 */
export function balance(state: AppState): number {
  return totalCredited(state) - totalSpent(state)
}

export function remainingRoom(state: AppState): number {
  return Math.max(0, POINT_CAP - balance(state))
}

export function redemptionsOn(state: AppState, appDate: string): Redemption[] {
  return activeRedemptions(state).filter((r) => r.appDate === appDate)
}

export function redemptionsInWeekOf(state: AppState, appDate: string): Redemption[] {
  const week = weekStartOf(appDate)
  return activeRedemptions(state).filter((r) => weekStartOf(r.appDate) === week)
}

export function tierCountOn(state: AppState, appDate: string, tier: Tier): number {
  return redemptionsOn(state, appDate).filter((r) => r.tier === tier).length
}

export function tierCountInWeekOf(state: AppState, appDate: string, tier: Tier): number {
  return redemptionsInWeekOf(state, appDate).filter((r) => r.tier === tier).length
}

/** Regel 10: Trainingseinheiten der laufenden App-Woche, rein informativ. */
export function workoutsInWeekOf(state: AppState, appDate: string): { done: number; target: number } {
  const week = weekStartOf(appDate)
  let done = 0
  for (const [date, day] of Object.entries(state.days)) {
    if (weekStartOf(date) === week && day.tasks.workout) done += 1
  }
  return { done, target: WORKOUTS_PER_WEEK_TARGET }
}

/** Nur ausdrücklich markierte Tage zählen gegen das Limit – Urlaub nicht (§6.8). */
export function markedFreeDaysInWeekOf(state: AppState, appDate: string): number {
  const week = weekStartOf(appDate)
  let count = 0
  for (const [date, day] of Object.entries(state.days)) {
    if (day.freeDay && weekStartOf(date) === week) count += 1
  }
  return count
}

export function hasEntries(state: AppState, appDate: string): boolean {
  const day = getDay(state, appDate)
  const anyTask = TASK_ORDER.some((id) => day.tasks[id])
  return anyTask || redemptionsOn(state, appDate).length > 0
}

/** Ein Tag gilt als geschafft bei Schritten + (Anker oder Nachtliste) (§3.7). */
export function isDayAchieved(state: AppState, appDate: string): boolean {
  const { tasks } = getDay(state, appDate)
  return Boolean(tasks.steps_6k && (tasks.anchor_meal || tasks.night_meal_list))
}

export function weightsSorted(state: AppState): WeightEntry[] {
  return [...state.weights].sort((a, b) => (a.appDate < b.appDate ? -1 : a.appDate > b.appDate ? 1 : 0))
}

/**
 * Pro Woche trägt der erste Eintrag die Trendkurve (§3.6). Spätere Einträge
 * derselben Woche bleiben gespeichert, gehen aber nicht in den Trend ein.
 */
export function weeklyTrend(state: AppState): WeightEntry[] {
  const firstPerWeek = new Map<string, WeightEntry>()
  for (const entry of weightsSorted(state)) {
    if (!firstPerWeek.has(entry.weekStart)) firstPerWeek.set(entry.weekStart, entry)
  }
  return [...firstPerWeek.values()]
}

export function latestWeight(state: AppState): WeightEntry | undefined {
  const sorted = weightsSorted(state)
  return sorted[sorted.length - 1]
}
