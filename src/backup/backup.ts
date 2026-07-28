// Export und Import der kompletten Datenbank als JSON (§9).
// Bewusst ohne Schema-Bibliothek: die Struktur ist klein und die Fehlermeldungen
// sollen dem Nutzer etwas sagen, nicht dem Validator.

import { SCHEMA_VERSION } from '../domain/state'
import {
  fail,
  succeed,
  type AppState,
  type Day,
  type Redemption,
  type Result,
  type Settings,
  type TaskEntry,
  type TaskId,
  type WeightEntry,
} from '../domain/types'
import { TASK_ORDER, TASK_POINTS, UNLOCKS, WEIGHT_MAX_KG, WEIGHT_MIN_KG } from '../domain/rules'
import { toAppDate, weekStartOf } from '../domain/appDay'
import { balance } from '../domain/selectors'

export const BACKUP_APP_ID = 'unter100'
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export interface BackupFile {
  app: string
  schemaVersion: number
  exportedAt: string
  settings: Settings
  days: Day[]
  redemptions: Redemption[]
  weights: WeightEntry[]
}

export function toBackup(state: AppState, now: Date): BackupFile {
  return {
    app: BACKUP_APP_ID,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    settings: state.settings,
    days: Object.values(state.days).sort((a, b) => (a.appDate < b.appDate ? -1 : 1)),
    redemptions: [...state.redemptions].sort((a, b) => a.id - b.id),
    weights: [...state.weights].sort((a, b) => (a.appDate < b.appDate ? -1 : 1)),
  }
}

export function backupFilename(now: Date): string {
  return `unter100-backup-${toAppDate(now)}.json`
}

export function serializeBackup(state: AppState, now: Date): string {
  return JSON.stringify(toBackup(state, now), null, 2)
}

// --- Import ---------------------------------------------------------------

type Obj = Record<string, unknown>

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function num(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

function str(v: unknown): v is string {
  return typeof v === 'string'
}

const MALFORMED = {
  code: 'backup_malformed' as const,
  reason: 'Die Datei passt nicht zum erwarteten Aufbau.',
}

function readSettings(v: unknown): Settings | undefined {
  if (!isObj(v)) return undefined
  if (!num(v.startWeightKg) || !num(v.targetWeightKg) || !num(v.stepGoal)) return undefined
  if (!num(v.weighDay) || v.weighDay < 0 || v.weighDay > 6) return undefined
  if (typeof v.onboardingDone !== 'boolean') return undefined

  const settings: Settings = {
    startWeightKg: v.startWeightKg,
    targetWeightKg: v.targetWeightKg,
    weighDay: v.weighDay as Settings['weighDay'],
    stepGoal: v.stepGoal as Settings['stepGoal'],
    remindersEnabled: v.remindersEnabled === true,
    reminderEveningTime: str(v.reminderEveningTime) ? v.reminderEveningTime : '21:30',
    reminderMorningTime: str(v.reminderMorningTime) ? v.reminderMorningTime : '08:00',
    onboardingDone: v.onboardingDone,
    schemaVersion: num(v.schemaVersion) ? v.schemaVersion : SCHEMA_VERSION,
  }
  if (str(v.vacationFrom)) settings.vacationFrom = v.vacationFrom
  if (str(v.vacationTo)) settings.vacationTo = v.vacationTo
  if (str(v.lastBackupAt)) settings.lastBackupAt = v.lastBackupAt

  if (isObj(v.dismissedHints) && str(v.dismissedHints.appDate) && Array.isArray(v.dismissedHints.ids)) {
    settings.dismissedHints = {
      appDate: v.dismissedHints.appDate,
      ids: v.dismissedHints.ids.filter(str),
    }
  }

  return settings
}

function readTaskEntry(v: unknown): TaskEntry | undefined {
  if (!isObj(v)) return undefined
  if (!str(v.checkedAt) || !num(v.pointsCredited) || !num(v.pointsExpired)) return undefined
  return {
    checkedAt: v.checkedAt,
    pointsCredited: v.pointsCredited,
    pointsExpired: v.pointsExpired,
  }
}

function readDay(v: unknown): Day | undefined {
  if (!isObj(v) || !str(v.appDate)) return undefined

  const tasks: Partial<Record<TaskId, TaskEntry>> = {}
  if (isObj(v.tasks)) {
    for (const id of TASK_ORDER) {
      const raw = v.tasks[id]
      if (raw === undefined) continue
      const entry = readTaskEntry(raw)
      if (!entry) return undefined
      tasks[id] = entry
    }
  }

  return {
    appDate: v.appDate,
    tasks,
    freeDay: v.freeDay === true,
    nightMealLocked: v.nightMealLocked === true,
  }
}

function readRedemption(v: unknown): Redemption | undefined {
  if (!isObj(v)) return undefined
  if (!num(v.id) || !str(v.appDate) || !str(v.unlockId) || !num(v.cost) || !str(v.redeemedAt)) {
    return undefined
  }
  if (v.tier !== 1 && v.tier !== 2 && v.tier !== 3) return undefined

  const redemption: Redemption = {
    id: v.id,
    appDate: v.appDate,
    unlockId: v.unlockId as Redemption['unlockId'],
    tier: v.tier,
    cost: v.cost,
    redeemedAt: v.redeemedAt,
  }
  if (str(v.undoneAt)) redemption.undoneAt = v.undoneAt
  const revoked = readTaskEntry(v.revokedNightMeal)
  if (revoked) redemption.revokedNightMeal = revoked
  return redemption
}

function readWeight(v: unknown): WeightEntry | undefined {
  if (!isObj(v)) return undefined
  if (!str(v.appDate) || !str(v.weekStart) || !num(v.kg)) return undefined
  return {
    appDate: v.appDate,
    recordedAt: str(v.recordedAt) ? v.recordedAt : `${v.appDate}T08:00:00.000Z`,
    weekStart: v.weekStart,
    kg: v.kg,
  }
}

function readAll<T>(raw: unknown, read: (v: unknown) => T | undefined): T[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: T[] = []
  for (const item of raw) {
    const parsed = read(item)
    if (!parsed) return undefined
    out.push(parsed)
  }
  return out
}

/**
 * Semantische Prüfung nach der Strukturprüfung. Eine Datei kann formal korrekt
 * sein und trotzdem Unsinn enthalten – doppelte Einlösungs-IDs, negative Kosten,
 * ein Gewicht von 900 kg. Solche Daten würden erst später in der Fachlogik
 * auffallen, wenn der Originalzustand längst überschrieben ist.
 */
function findInconsistency(state: AppState): string | undefined {
  const { settings, days, redemptions, weights } = state
  const inWeightRange = (kg: number) => kg >= WEIGHT_MIN_KG && kg <= WEIGHT_MAX_KG

  if (!inWeightRange(settings.startWeightKg)) return 'Startgewicht außerhalb des gültigen Bereichs.'
  if (!inWeightRange(settings.targetWeightKg)) return 'Zielgewicht außerhalb des gültigen Bereichs.'
  if (![6000, 8000, 10000].includes(settings.stepGoal)) return 'Unbekanntes Schrittziel.'

  const seenRedemptions = new Set<number>()
  for (const redemption of redemptions) {
    if (seenRedemptions.has(redemption.id)) return `Doppelte Einlösungs-ID ${redemption.id}.`
    seenRedemptions.add(redemption.id)

    const unlock = UNLOCKS[redemption.unlockId]
    if (!unlock) return `Unbekannte Freischaltung "${redemption.unlockId}".`
    if (unlock.tier !== redemption.tier) return `Falsche Stufe bei "${redemption.unlockId}".`
    if (redemption.cost < 0) return 'Negative Kosten bei einer Einlösung.'
    if (!DATE_PATTERN.test(redemption.appDate)) return 'Ungültiges Datum bei einer Einlösung.'
  }

  for (const [key, day] of Object.entries(days)) {
    if (key !== day.appDate) return 'Tageseintrag unter falschem Schlüssel.'
    if (!DATE_PATTERN.test(day.appDate)) return `Ungültiges Datum "${day.appDate}".`

    for (const taskId of TASK_ORDER) {
      const entry = day.tasks[taskId]
      if (!entry) continue
      if (entry.pointsCredited < 0 || entry.pointsExpired < 0) return 'Negative Punkte im Verlauf.'
      // Gutgeschrieben plus verfallen ergibt immer den vollen Punktwert.
      if (entry.pointsCredited + entry.pointsExpired !== TASK_POINTS[taskId]) {
        return `Punktesumme passt nicht zu "${taskId}" am ${day.appDate}.`
      }
    }
  }

  const seenWeights = new Set<string>()
  for (const entry of weights) {
    if (seenWeights.has(entry.appDate)) return `Zwei Gewichte für den ${entry.appDate}.`
    seenWeights.add(entry.appDate)
    if (!DATE_PATTERN.test(entry.appDate)) return 'Ungültiges Datum bei einem Gewicht.'
    if (!inWeightRange(entry.kg)) return `Gewicht ${entry.kg} kg liegt außerhalb des Bereichs.`
    if (entry.weekStart !== weekStartOf(entry.appDate)) {
      return `Wochenzuordnung passt nicht zum ${entry.appDate}.`
    }
  }

  if (balance(state) < 0) return 'Der Kontostand wäre negativ.'

  return undefined
}

export function parseBackup(raw: unknown): Result<AppState> {
  if (!isObj(raw)) return fail(MALFORMED)
  if (raw.app !== BACKUP_APP_ID) {
    return fail({ code: 'backup_foreign', reason: 'Das ist kein Unter-100-Backup.' })
  }
  if (!num(raw.schemaVersion)) return fail(MALFORMED)
  if (raw.schemaVersion > SCHEMA_VERSION) {
    return fail({
      code: 'backup_too_new',
      reason: 'Das Backup stammt aus einer neueren Version. Bitte erst die App aktualisieren.',
    })
  }

  const settings = readSettings(raw.settings)
  const days = readAll(raw.days, readDay)
  const redemptions = readAll(raw.redemptions, readRedemption)
  const weights = readAll(raw.weights, readWeight)

  if (!settings || !days || !redemptions || !weights) return fail(MALFORMED)

  const byDate: Record<string, Day> = {}
  for (const day of days) byDate[day.appDate] = day

  const state: AppState = { settings, days: byDate, redemptions, weights }
  const inconsistency = findInconsistency(state)
  if (inconsistency) {
    return fail({ code: 'backup_inconsistent', reason: `Backup nicht plausibel: ${inconsistency}` })
  }

  return succeed(state)
}

export function parseBackupJson(text: string): Result<AppState> {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return fail({ code: 'backup_unreadable', reason: 'Die Datei lässt sich nicht lesen.' })
  }
  return parseBackup(raw)
}
