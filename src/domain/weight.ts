// Gewicht erfassen und auswerten (§3.6, §6.9).

import { addDays, daysBetween, toAppDate, weekStartOf } from './appDay'
import { WEIGHT_MAX_KG, WEIGHT_MIN_KG } from './rules'
import { latestWeight, weeklyTrend } from './selectors'
import {
  ALLOWED,
  blocked,
  fail,
  succeed,
  type AppState,
  type Availability,
  type Result,
} from './types'

export function roundKg(kg: number): number {
  return Math.round(kg * 10) / 10
}

export function canRecordWeight(kg: number): Availability {
  if (!Number.isFinite(kg) || kg < WEIGHT_MIN_KG || kg > WEIGHT_MAX_KG) {
    return blocked('invalid_weight', `Bitte einen Wert zwischen ${WEIGHT_MIN_KG} und ${WEIGHT_MAX_KG} kg.`)
  }
  return ALLOWED
}

/**
 * Ein Eintrag pro App-Tag; ein zweiter am selben Tag korrigiert den ersten.
 * Die App-Woche wird beim Speichern eingefroren (§6.9).
 */
export function recordWeight(state: AppState, kg: number, now: Date): Result<AppState> {
  const gate = canRecordWeight(kg)
  if (!gate.allowed) return fail(gate)

  const appDate = toAppDate(now)
  const next = structuredClone(state)
  const entry = {
    appDate,
    recordedAt: now.toISOString(),
    weekStart: weekStartOf(appDate),
    kg: roundKg(kg),
  }

  const existing = next.weights.findIndex((w) => w.appDate === appDate)
  if (existing >= 0) next.weights[existing] = entry
  else next.weights.push(entry)

  return succeed(next)
}

/** Differenz zum Zielgewicht. Positiv = noch zu gehen. */
export function distanceToGoal(state: AppState): number | undefined {
  const latest = latestWeight(state)
  if (!latest) return undefined
  return roundKg(latest.kg - state.settings.targetWeightKg)
}

/**
 * Durchschnittlicher Wochenverlust über die letzten `weeks` Wochen.
 *
 * Geteilt wird durch die tatsächlich vergangenen Wochen, nicht durch die Anzahl
 * der Einträge: wer zwei Wochen nicht auf die Waage steigt und dann 1,5 kg
 * weniger wiegt, hat 0,5 kg pro Woche verloren, nicht 1,5.
 *
 * undefined, solange die Historie kürzer als `weeks` Wochen ist – über einen
 * Zeitraum, den es noch nicht gibt, lässt sich nichts mitteln.
 */
export function averageWeeklyLoss(state: AppState, weeks: number): number | undefined {
  const trend = weeklyTrend(state)
  const last = trend[trend.length - 1]
  if (!last) return undefined

  const windowStart = addDays(last.weekStart, -weeks * 7)
  const first = trend.find((entry) => entry.weekStart >= windowStart)
  if (!first) return undefined

  const spanWeeks = daysBetween(first.weekStart, last.weekStart) / 7
  if (spanWeeks < weeks) return undefined

  return (first.kg - last.kg) / spanWeeks
}

export interface GoalProgress {
  startKg: number
  currentKg: number
  targetKg: number
  /** Bereits geschafft, in kg. Kann negativ sein. */
  lostKg: number
  /** Gesamtstrecke Start → Ziel. */
  totalKg: number
  /** Anteil der Strecke, 0–1. */
  fraction: number
}

/** Start → aktuell → Ziel. Die zentrale Fortschrittsanzeige der App. */
export function goalProgress(state: AppState): GoalProgress | undefined {
  const latest = latestWeight(state)
  if (!latest) return undefined

  const { startWeightKg, targetWeightKg } = state.settings
  const totalKg = startWeightKg - targetWeightKg
  const lostKg = startWeightKg - latest.kg

  return {
    startKg: startWeightKg,
    currentKg: latest.kg,
    targetKg: targetWeightKg,
    lostKg: roundKg(lostKg),
    totalKg: roundKg(totalKg),
    fraction: totalKg <= 0 ? 1 : Math.max(0, Math.min(1, lostKg / totalKg)),
  }
}

/**
 * Löscht einen Gewichtseintrag – die einzige Ausnahme von "nicht notiert = nicht
 * passiert" (§6.4). Das Prinzip schützt Punkte vor nachträglicher Erfindung;
 * ein vertippter Messwert ist aber keine Regelverletzung, sondern ein Tippfehler,
 * der sonst für immer die Kurve verzieht und Fehlhinweise auslöst.
 */
export function removeWeight(state: AppState, appDate: string): Result<AppState> {
  const index = state.weights.findIndex((entry) => entry.appDate === appDate)
  if (index < 0) return fail(blocked('unknown_weight', 'Diesen Eintrag gibt es nicht.'))

  const next = structuredClone(state)
  next.weights.splice(index, 1)
  return succeed(next)
}

export type TrendHint = { kind: 'fast' | 'slow'; text: string }

/**
 * Zielkorridor 0,3–0,7 kg pro Woche (Regel 12). Dezente Hinweise, keine Alarme:
 * §7 verbietet Schuld-Sprache und rote Warnfarben.
 */
export function trendHint(state: AppState): TrendHint | undefined {
  const overFour = averageWeeklyLoss(state, 4)
  if (overFour !== undefined && overFour > 0.7) {
    return { kind: 'fast', text: 'Schneller als geplant – langsamer ist nachhaltiger.' }
  }

  const overThree = averageWeeklyLoss(state, 3)
  if (overThree !== undefined && overThree < 0.3) {
    return { kind: 'slow', text: 'Hält sich gerade. Ein Blick auf die Stagnations-Leiter?' }
  }

  return undefined
}
