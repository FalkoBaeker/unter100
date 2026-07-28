import { describe, expect, it } from 'vitest'
import { canMarkFreeDay, clearFreeDay, markFreeDay, setVacation } from './freeDay'
import { checkTask } from './ledger'
import { redeem } from './redeem'
import { isFreeDay, markedFreeDaysInWeekOf } from './selectors'
import { at, earn, expectBlocked, fresh, seedBalance, unwrap } from './testkit'

const NOW = at('2026-07-28 18:00') // Dienstag
const TODAY = '2026-07-28'

describe('Regelfrei markieren (§3.5)', () => {
  it('markiert den laufenden App-Tag', () => {
    const state = unwrap(markFreeDay(fresh(), NOW))
    expect(isFreeDay(state, TODAY)).toBe(true)
  })

  it('sperrt Aufgaben und Einlösungen', () => {
    let state = seedBalance(fresh(), 10, TODAY)
    state = unwrap(markFreeDay(state, NOW))
    expectBlocked(checkTask(state, 'steps_6k', NOW), 'free_day')
    expectBlocked(redeem(state, 's1_beer', NOW), 'free_day')
  })

  it('blockiert, solange Haken gesetzt sind (§6.8)', () => {
    const state = earn(fresh(), NOW, 'steps_6k')
    expectBlocked(markFreeDay(state, NOW), 'has_entries')
  })

  it('blockiert, solange eine Einlösung existiert', () => {
    let state = seedBalance(fresh(), 10, TODAY)
    state = unwrap(redeem(state, 's1_beer', NOW))
    expectBlocked(markFreeDay(state, NOW), 'has_entries')
  })

  it('lässt nur einen markierten Tag pro Woche zu', () => {
    const state = unwrap(markFreeDay(fresh(), NOW))
    expectBlocked(markFreeDay(state, at('2026-07-30 18:00')), 'free_day_week_limit')
  })

  it('gibt in der Folgewoche wieder frei', () => {
    const state = unwrap(markFreeDay(fresh(), NOW))
    expect(canMarkFreeDay(state, at('2026-08-03 18:00')).allowed).toBe(true)
  })

  it('lässt sich bis 03:59 zurücknehmen', () => {
    let state = unwrap(markFreeDay(fresh(), NOW))
    state = unwrap(clearFreeDay(state, at('2026-07-29 03:30')))
    expect(isFreeDay(state, TODAY)).toBe(false)
    expect(markedFreeDaysInWeekOf(state, TODAY)).toBe(0)
  })

  it('greift nach 04:00 nicht mehr auf den Vortag', () => {
    const state = unwrap(markFreeDay(fresh(), NOW))
    expectBlocked(clearFreeDay(state, at('2026-07-29 04:01')), 'not_free_day')
    expect(isFreeDay(state, TODAY)).toBe(true)
  })
})

describe('Urlaubsmodus (§4.6)', () => {
  it('setzt einen ganzen Bereich regelfrei', () => {
    const state = unwrap(setVacation(fresh(), '2026-08-10', '2026-08-20', NOW))
    expect(isFreeDay(state, '2026-08-09')).toBe(false)
    expect(isFreeDay(state, '2026-08-10')).toBe(true)
    expect(isFreeDay(state, '2026-08-15')).toBe(true)
    expect(isFreeDay(state, '2026-08-20')).toBe(true)
    expect(isFreeDay(state, '2026-08-21')).toBe(false)
  })

  it('zählt nicht gegen das Wochenlimit für markierte Tage', () => {
    const state = unwrap(setVacation(fresh(), '2026-08-10', '2026-08-20', NOW))
    expect(markedFreeDaysInWeekOf(state, '2026-08-12')).toBe(0)
  })

  it('lässt sich nicht rückwirkend setzen', () => {
    expectBlocked(setVacation(fresh(), '2026-07-20', '2026-07-25', NOW), 'vacation_in_past')
  })

  it('erlaubt den Start ab heute', () => {
    const state = unwrap(setVacation(fresh(), TODAY, '2026-08-05', NOW))
    expect(isFreeDay(state, TODAY)).toBe(true)
  })

  it('lehnt verdrehte Bereiche ab', () => {
    expectBlocked(setVacation(fresh(), '2026-08-20', '2026-08-10', NOW), 'vacation_range_invalid')
  })

  it('hält die manuelle Markierung während des Urlaubs zurück', () => {
    const state = unwrap(setVacation(fresh(), TODAY, '2026-08-05', NOW))
    expectBlocked(markFreeDay(state, NOW), 'vacation_locked')
  })
})
