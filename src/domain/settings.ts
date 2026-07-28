// Einstellungen ändern – mit Validierung, damit die UI nicht an der Domäne
// vorbeischreibt.

import { toAppDate } from './appDay'
import { WEIGHT_MAX_KG, WEIGHT_MIN_KG } from './rules'
import { roundKg } from './weight'
import {
  ALLOWED,
  blocked,
  fail,
  succeed,
  type AppState,
  type Availability,
  type Result,
  type Settings,
  type StepGoal,
  type Weekday,
} from './types'

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/

/** "21:30" → 1290. undefined bei ungültigem Format. */
export function minutesOfDay(time: string): number | undefined {
  const match = TIME_PATTERN.exec(time)
  if (!match) return undefined
  return Number(match[1]) * 60 + Number(match[2])
}

function patch(state: AppState, changes: Partial<Settings>): AppState {
  const next = structuredClone(state)
  next.settings = { ...next.settings, ...changes }
  return next
}

export function setStepGoal(state: AppState, goal: StepGoal): Result<AppState> {
  return succeed(patch(state, { stepGoal: goal }))
}

export function setWeighDay(state: AppState, day: Weekday): Result<AppState> {
  return succeed(patch(state, { weighDay: day }))
}

export function setRemindersEnabled(state: AppState, enabled: boolean): Result<AppState> {
  return succeed(patch(state, { remindersEnabled: enabled }))
}

export function canSetTargetWeight(state: AppState, kg: number): Availability {
  if (!Number.isFinite(kg) || kg < WEIGHT_MIN_KG || kg > WEIGHT_MAX_KG) {
    return blocked('invalid_weight', `Bitte einen Wert zwischen ${WEIGHT_MIN_KG} und ${WEIGHT_MAX_KG} kg.`)
  }
  if (kg >= state.settings.startWeightKg) {
    return blocked('target_above_start', 'Das Ziel muss unter dem Startgewicht liegen.')
  }
  return ALLOWED
}

export function setTargetWeight(state: AppState, kg: number): Result<AppState> {
  const gate = canSetTargetWeight(state, kg)
  if (!gate.allowed) return fail(gate)
  return succeed(patch(state, { targetWeightKg: roundKg(kg) }))
}

export function setReminderTimes(state: AppState, evening: string, morning: string): Result<AppState> {
  if (minutesOfDay(evening) === undefined || minutesOfDay(morning) === undefined) {
    return fail(blocked('invalid_time', 'Bitte eine Uhrzeit im Format HH:MM.'))
  }
  return succeed(patch(state, { reminderEveningTime: evening, reminderMorningTime: morning }))
}

export function markBackupDone(state: AppState, now: Date): AppState {
  return patch(state, { lastBackupAt: now.toISOString() })
}

/**
 * Weggeklickte Hinweise gelten für den laufenden App-Tag. Gespeichert statt nur
 * im Komponenten-State, sonst kommen sie beim Tabwechsel oder Neuladen zurück.
 */
export function dismissHint(state: AppState, id: string, now: Date): Result<AppState> {
  const appDate = toAppDate(now)
  const current = state.settings.dismissedHints
  const ids = current?.appDate === appDate ? current.ids : []
  if (ids.includes(id)) return succeed(state)
  return succeed(patch(state, { dismissedHints: { appDate, ids: [...ids, id] } }))
}

export function isHintDismissed(state: AppState, id: string, appDate: string): boolean {
  const current = state.settings.dismissedHints
  return current?.appDate === appDate && current.ids.includes(id)
}

// ---------- Onboarding ----------

export interface OnboardingInput {
  startWeightKg: number
  targetWeightKg: number
  weighDay: Weekday
  stepGoal: StepGoal
}

export function canCompleteOnboarding(input: OnboardingInput): Availability {
  const inRange = (kg: number) => Number.isFinite(kg) && kg >= WEIGHT_MIN_KG && kg <= WEIGHT_MAX_KG

  if (!inRange(input.startWeightKg)) {
    return blocked('invalid_weight', `Startgewicht: bitte ${WEIGHT_MIN_KG}–${WEIGHT_MAX_KG} kg.`)
  }
  if (!inRange(input.targetWeightKg)) {
    return blocked('invalid_weight', `Zielgewicht: bitte ${WEIGHT_MIN_KG}–${WEIGHT_MAX_KG} kg.`)
  }
  if (input.targetWeightKg >= input.startWeightKg) {
    return blocked('target_above_start', 'Das Ziel muss unter dem Startgewicht liegen.')
  }
  return ALLOWED
}

export function completeOnboarding(state: AppState, input: OnboardingInput): Result<AppState> {
  const gate = canCompleteOnboarding(input)
  if (!gate.allowed) return fail(gate)

  return succeed(
    patch(state, {
      startWeightKg: roundKg(input.startWeightKg),
      targetWeightKg: roundKg(input.targetWeightKg),
      weighDay: input.weighDay,
      stepGoal: input.stepGoal,
      onboardingDone: true,
    }),
  )
}
