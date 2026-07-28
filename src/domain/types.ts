// Datentypen der Fachlogik. Bewusst frei von IndexedDB- und UI-Belangen:
// die Persistenzschicht spiegelt diese Strukturen nur in Stores.

export type TaskId =
  | 'steps_6k'
  | 'anchor_meal'
  | 'night_meal_list'
  | 'workout'
  | 'steps_10k'

export type Tier1Id =
  | 's1_beer'
  | 's1_sweets'
  | 's1_bread'
  | 's1_chips'
  | 's1_dessert'
  | 's1_second_night'

export type Tier2Id =
  | 's2_beers'
  | 's2_sweets_night'
  | 's2_restaurant_dessert'
  | 's2_extra_portion'
  | 's2_free_night_meal'

export type Tier3Id = 's3_pizza' | 's3_mcmenu' | 's3_party'

export type UnlockId = Tier1Id | Tier2Id | Tier3Id
export type Tier = 1 | 2 | 3

/**
 * Ein abgehakter Task. `pointsCredited` und `pointsExpired` sind getrennt,
 * weil der 40er-Deckel eine Aufgabe halbieren kann: bei Kontostand 39 bringt
 * `workout` 1 Punkt und lässt 1 verfallen (§6.1, Akzeptanzkriterium 2).
 */
export interface TaskEntry {
  checkedAt: string
  pointsCredited: number
  pointsExpired: number
}

export interface Day {
  appDate: string
  tasks: Partial<Record<TaskId, TaskEntry>>
  freeDay: boolean
  /** true nach Einlösung von s2_free_night_meal (§3.2). */
  nightMealLocked: boolean
}

export interface Redemption {
  id: number
  appDate: string
  unlockId: UnlockId
  tier: Tier
  cost: number
  redeemedAt: string
  /** Gesetzt beim 5-Minuten-Undo; zählt danach nirgends mehr (§6.6). */
  undoneAt?: string
  /**
   * Nur bei s2_free_night_meal: der beim Einlösen entfernte night_meal_list-
   * Eintrag, damit das Undo ihn identisch zurücklegen kann.
   */
  revokedNightMeal?: TaskEntry
}

export interface WeightEntry {
  appDate: string
  recordedAt: string
  /** Montag der App-Woche – der erste Eintrag je Woche trägt die Trendkurve. */
  weekStart: string
  kg: number
}

export type StepGoal = 6000 | 8000 | 10000
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

export interface Settings {
  startWeightKg: number
  targetWeightKg: number
  weighDay: Weekday
  stepGoal: StepGoal
  remindersEnabled: boolean
  reminderEveningTime: string
  reminderMorningTime: string
  /** Urlaubsmodus, App-Daten inklusive. Nur ab heute vorwärts setzbar. */
  vacationFrom?: string
  vacationTo?: string
  onboardingDone: boolean
  lastBackupAt?: string
  /** Weggeklickte Hinweise des laufenden App-Tags; ältere Tage verfallen. */
  dismissedHints?: { appDate: string; ids: string[] }
  schemaVersion: number
}

export interface AppState {
  settings: Settings
  days: Record<string, Day>
  redemptions: Redemption[]
  weights: WeightEntry[]
}

export type BlockCode =
  | 'free_day'
  | 'night_meal_locked'
  | 'already_checked'
  | 'not_checked'
  | 'insufficient_points'
  | 'spent_points'
  | 'tier1_day_limit'
  | 'tier2_week_limit'
  | 'tier3_week_limit'
  | 'undo_window_closed'
  | 'already_undone'
  | 'unknown_redemption'
  | 'has_entries'
  | 'free_day_week_limit'
  | 'not_free_day'
  | 'vacation_locked'
  | 'vacation_in_past'
  | 'vacation_range_invalid'
  | 'invalid_weight'
  | 'unknown_weight'
  | 'target_above_start'
  | 'invalid_time'
  | 'backup_unreadable'
  | 'backup_foreign'
  | 'backup_too_new'
  | 'backup_malformed'
  | 'backup_inconsistent'

export type Availability =
  | { allowed: true }
  | { allowed: false; code: BlockCode; reason: string }

export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; code: BlockCode; reason: string }

export const ALLOWED: Availability = { allowed: true }

export function blocked(code: BlockCode, reason: string): Availability & { allowed: false } {
  return { allowed: false, code, reason }
}

export function fail<T>(from: { code: BlockCode; reason: string }): Result<T> {
  return { ok: false, code: from.code, reason: from.reason }
}

export function succeed<T>(value: T): Result<T> {
  return { ok: true, value }
}
