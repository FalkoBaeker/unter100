import { describe, expect, it } from 'vitest'
import { markFreeDay } from './freeDay'
import { checkTask } from './ledger'
import { computeStreak } from './streak'
import { at, fresh, unwrap } from './testkit'
import type { AppState, TaskId } from './types'

const EVENING = '20:00'

function on(state: AppState, date: string, ...tasks: TaskId[]): AppState {
  return tasks.reduce((s, task) => unwrap(checkTask(s, task, at(`${date} ${EVENING}`))), state)
}

/** Ein Tag, der die Streak-Bedingung erfüllt: Schritte + Anker (§3.7). */
function achieved(state: AppState, date: string): AppState {
  return on(state, date, 'steps_6k', 'anchor_meal')
}

describe('Streak (§3.7)', () => {
  it('startet bei null', () => {
    expect(computeStreak(fresh(), at('2026-07-28 20:00'))).toBe(0)
  })

  it('zählt aufeinanderfolgende geschaffte Tage', () => {
    let state = fresh()
    state = achieved(state, '2026-07-26')
    state = achieved(state, '2026-07-27')
    state = achieved(state, '2026-07-28')
    expect(computeStreak(state, at('2026-07-28 21:00'))).toBe(3)
  })

  it('akzeptiert Schritte plus Nachtliste', () => {
    const state = on(fresh(), '2026-07-28', 'steps_6k', 'night_meal_list')
    expect(computeStreak(state, at('2026-07-28 21:00'))).toBe(1)
  })

  it('zählt einen Tag ohne Schritte nicht', () => {
    const state = on(fresh(), '2026-07-28', 'anchor_meal', 'night_meal_list', 'workout')
    expect(computeStreak(state, at('2026-07-28 21:00'))).toBe(0)
  })

  it('bricht bei einer Lücke ab', () => {
    let state = fresh()
    state = achieved(state, '2026-07-25')
    state = achieved(state, '2026-07-26')
    // 27. fehlt
    state = achieved(state, '2026-07-28')
    expect(computeStreak(state, at('2026-07-28 21:00'))).toBe(1)
  })

  it('fällt am nächsten Morgen nicht auf null', () => {
    let state = fresh()
    state = achieved(state, '2026-07-27')
    state = achieved(state, '2026-07-28')

    // 29., 10:00 – heute ist noch nichts abgehakt, gestern aber schon.
    expect(computeStreak(state, at('2026-07-29 10:00'))).toBe(2)
  })

  it('fällt nach einem komplett verpassten Tag', () => {
    let state = fresh()
    state = achieved(state, '2026-07-27')
    state = achieved(state, '2026-07-28')
    expect(computeStreak(state, at('2026-07-30 10:00'))).toBe(0)
  })
})

describe('Streak und regelfreie Tage (§11.10)', () => {
  it('überbrückt einen markierten regelfreien Tag', () => {
    let state = fresh()
    state = achieved(state, '2026-07-27')
    state = unwrap(markFreeDay(state, at('2026-07-28 12:00')))
    state = achieved(state, '2026-07-29')

    // Der regelfreie Tag unterbricht nicht und zählt nicht hoch.
    expect(computeStreak(state, at('2026-07-29 21:00'))).toBe(2)
  })

  it('überbrückt einen Urlaubsbereich', () => {
    let state = fresh()
    state = achieved(state, '2026-07-27')
    state.settings.vacationFrom = '2026-07-28'
    state.settings.vacationTo = '2026-07-31'
    state = achieved(state, '2026-08-01')

    expect(computeStreak(state, at('2026-08-01 21:00'))).toBe(2)
  })

  it('bleibt am regelfreien Tag selbst stehen', () => {
    let state = fresh()
    state = achieved(state, '2026-07-27')
    state = unwrap(markFreeDay(state, at('2026-07-28 12:00')))
    expect(computeStreak(state, at('2026-07-28 21:00'))).toBe(1)
  })
})
