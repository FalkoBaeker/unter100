import { describe, expect, it } from 'vitest'
import {
  canCompleteOnboarding,
  completeOnboarding,
  dismissHint,
  isHintDismissed,
  minutesOfDay,
  setReminderTimes,
  setStepGoal,
  setTargetWeight,
} from './settings'
import { at, expectBlocked, fresh, unwrap } from './testkit'

describe('Uhrzeiten', () => {
  it('parst HH:MM', () => {
    expect(minutesOfDay('21:30')).toBe(1290)
    expect(minutesOfDay('00:00')).toBe(0)
    expect(minutesOfDay('23:59')).toBe(1439)
  })

  it('weist Unsinn ab', () => {
    expect(minutesOfDay('24:00')).toBeUndefined()
    expect(minutesOfDay('9:30')).toBeUndefined()
    expect(minutesOfDay('halb zehn')).toBeUndefined()
  })

  it('speichert nur gültige Zeiten', () => {
    const state = unwrap(setReminderTimes(fresh(), '22:15', '07:45'))
    expect(state.settings.reminderEveningTime).toBe('22:15')
    expect(state.settings.reminderMorningTime).toBe('07:45')
    expectBlocked(setReminderTimes(state, '25:00', '07:45'), 'invalid_time')
  })
})

describe('Zielgewicht', () => {
  it('hält sich an die Gewichtsgrenzen der Domäne', () => {
    expectBlocked(setTargetWeight(fresh(), 5), 'invalid_weight')
    expectBlocked(setTargetWeight(fresh(), 300), 'invalid_weight')
  })

  it('muss unter dem Startgewicht liegen', () => {
    // Startgewicht ist 110.
    expectBlocked(setTargetWeight(fresh(), 110), 'target_above_start')
    expectBlocked(setTargetWeight(fresh(), 115), 'target_above_start')
    expect(unwrap(setTargetWeight(fresh(), 98.5)).settings.targetWeightKg).toBe(98.5)
  })
})

describe('Schrittziel', () => {
  it('verschiebt die Schwelle', () => {
    const state = unwrap(setStepGoal(fresh(), 8000))
    expect(state.settings.stepGoal).toBe(8000)
  })
})

describe('Onboarding-Validierung', () => {
  const base = { weighDay: 1 as const, stepGoal: 6000 as const }

  it('nimmt plausible Werte an', () => {
    const state = unwrap(
      completeOnboarding(fresh(), { ...base, startWeightKg: 110, targetWeightKg: 99.9 }),
    )
    expect(state.settings.onboardingDone).toBe(true)
    expect(state.settings.startWeightKg).toBe(110)
  })

  it('ersetzt Unsinn nicht still durch den Default', () => {
    expectBlocked(
      completeOnboarding(fresh(), { ...base, startWeightKg: Number.NaN, targetWeightKg: 99.9 }),
      'invalid_weight',
    )
    expectBlocked(
      completeOnboarding(fresh(), { ...base, startWeightKg: 110, targetWeightKg: 3 }),
      'invalid_weight',
    )
  })

  it('lehnt ein Ziel über dem Start ab', () => {
    const gate = canCompleteOnboarding({ ...base, startWeightKg: 100, targetWeightKg: 105 })
    expect(gate.allowed).toBe(false)
    if (!gate.allowed) expect(gate.code).toBe('target_above_start')
  })
})

describe('Weggeklickte Hinweise (§8)', () => {
  const NOW = at('2026-07-28 21:00')

  it('merkt sich den Hinweis für den App-Tag', () => {
    const state = unwrap(dismissHint(fresh(), 'evening', NOW))
    expect(isHintDismissed(state, 'evening', '2026-07-28')).toBe(true)
    expect(isHintDismissed(state, 'backup', '2026-07-28')).toBe(false)
  })

  it('überlebt einen Tabwechsel, weil es im Zustand liegt', () => {
    let state = unwrap(dismissHint(fresh(), 'evening', NOW))
    state = unwrap(dismissHint(state, 'backup', NOW))
    expect(state.settings.dismissedHints?.ids).toEqual(['evening', 'backup'])
  })

  it('gilt nur für den Tag, an dem weggeklickt wurde', () => {
    const state = unwrap(dismissHint(fresh(), 'evening', NOW))
    expect(isHintDismissed(state, 'evening', '2026-07-29')).toBe(false)
  })

  it('behandelt die Nacht noch als denselben Tag', () => {
    const state = unwrap(dismissHint(fresh(), 'evening', NOW))
    // 01:30 gehört zum App-Tag des Vortags – der Hinweis bleibt weg.
    expect(isHintDismissed(state, 'evening', '2026-07-28')).toBe(true)
    const later = unwrap(dismissHint(state, 'evening', at('2026-07-29 01:30')))
    expect(later.settings.dismissedHints?.appDate).toBe('2026-07-28')
  })
})
