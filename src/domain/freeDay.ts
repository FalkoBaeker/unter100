// Regelfreie Tage und Urlaubsmodus (§3.5, §6.8).

import { toAppDate } from './appDay'
import { FREE_DAYS_PER_WEEK } from './rules'
import { getDay, hasEntries, isVacation, markedFreeDaysInWeekOf } from './selectors'
import {
  ALLOWED,
  blocked,
  fail,
  succeed,
  type AppState,
  type Availability,
  type Result,
} from './types'

export function canMarkFreeDay(state: AppState, now: Date): Availability {
  const appDate = toAppDate(now)

  if (isVacation(state.settings, appDate)) {
    return blocked('vacation_locked', 'Urlaubsmodus läuft – der Tag ist ohnehin regelfrei.')
  }
  if (getDay(state, appDate).freeDay) {
    return blocked('free_day', 'Heute ist schon regelfrei.')
  }
  // §6.8: erst die Einträge des Tages auflösen, sonst wären Punkte im Spiel.
  if (hasEntries(state, appDate)) {
    return blocked('has_entries', 'Erst die Haken von heute entfernen.')
  }
  if (markedFreeDaysInWeekOf(state, appDate) >= FREE_DAYS_PER_WEEK) {
    return blocked('free_day_week_limit', 'Diese Woche schon einen regelfreien Tag genutzt.')
  }
  return ALLOWED
}

export function markFreeDay(state: AppState, now: Date): Result<AppState> {
  const gate = canMarkFreeDay(state, now)
  if (!gate.allowed) return fail(gate)

  const appDate = toAppDate(now)
  const next = structuredClone(state)
  next.days[appDate] = { appDate, tasks: {}, freeDay: true, nightMealLocked: false }
  return succeed(next)
}

export function canClearFreeDay(state: AppState, now: Date): Availability {
  const appDate = toAppDate(now)
  if (isVacation(state.settings, appDate)) {
    return blocked('vacation_locked', 'Der Urlaubsmodus setzt diesen Tag regelfrei.')
  }
  if (!getDay(state, appDate).freeDay) {
    return blocked('not_free_day', 'Heute ist nicht als regelfrei markiert.')
  }
  return ALLOWED
}

/** Rücknahme ist bis 03:59 möglich, weil sie nur den laufenden Tag betrifft. */
export function clearFreeDay(state: AppState, now: Date): Result<AppState> {
  const gate = canClearFreeDay(state, now)
  if (!gate.allowed) return fail(gate)

  const appDate = toAppDate(now)
  const next = structuredClone(state)
  delete next.days[appDate]
  return succeed(next)
}

/**
 * Urlaubsmodus nur ab heute vorwärts: rückwirkend gesetzte Bereiche würden
 * vergangene Tage umschreiben und damit §6.4 brechen.
 */
export function canSetVacation(from: string, to: string, now: Date): Availability {
  if (to < from) {
    return blocked('vacation_range_invalid', 'Das Enddatum liegt vor dem Start.')
  }
  if (from < toAppDate(now)) {
    return blocked('vacation_in_past', 'Urlaub lässt sich nur ab heute eintragen.')
  }
  return ALLOWED
}

export function setVacation(state: AppState, from: string, to: string, now: Date): Result<AppState> {
  const gate = canSetVacation(from, to, now)
  if (!gate.allowed) return fail(gate)

  const next = structuredClone(state)
  next.settings.vacationFrom = from
  next.settings.vacationTo = to
  return succeed(next)
}

export function clearVacation(state: AppState): AppState {
  const next = structuredClone(state)
  delete next.settings.vacationFrom
  delete next.settings.vacationTo
  return next
}
