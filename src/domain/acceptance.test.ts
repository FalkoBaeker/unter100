// Die Akzeptanzkriterien aus §11, eins zu eins und in ihrer Reihenfolge.
// Kriterium 1 (Flugmodus) und 8 (Export/Import) brauchen Persistenz bzw.
// Service Worker und werden in Phase 2 und 4 nachgezogen.

import { describe, expect, it } from 'vitest'
import { parseBackupJson, serializeBackup } from '../backup/backup'
import { markFreeDay } from './freeDay'
import { checkTask, uncheckTask } from './ledger'
import { canRedeem, redeem, undoRedemption } from './redeem'
import { balance, creditedOn, expiredOn, getDay, isFreeDay } from './selectors'
import { computeStreak } from './streak'
import { at, earn, expectBlocked, fresh, seedBalance, unwrap } from './testkit'

describe('§11.1 – Offline-Betrieb', () => {
  // Braucht einen echten Service Worker und lässt sich hier nicht abbilden.
  // Nachgewiesen im Produktions-Build: Server gestoppt, Seite neu geladen,
  // Onboarding, Abhaken und alle vier Tabs liefen weiter. Wiederholbar mit
  // `npm run build && npx vite preview`, dann den Server beenden und neu laden.
  it.todo('alle vier Tabs funktionieren ohne Netz (manueller Nachweis, siehe README)')
})

describe('§11.2 – Konto steigt und sinkt, Deckel greift', () => {
  it('steigt beim Abhaken und sinkt beim Abwählen', () => {
    let state = earn(fresh(), at('2026-07-28 20:00'), 'anchor_meal')
    expect(balance(state)).toBe(1)
    state = unwrap(uncheckTask(state, 'anchor_meal', at('2026-07-28 20:05')))
    expect(balance(state)).toBe(0)
  })

  it('gibt bei Konto 39 nur einen der zwei Workout-Punkte und lässt einen verfallen', () => {
    const now = at('2026-07-28 20:00')
    let state = seedBalance(fresh(), 39, '2026-07-28')
    expect(balance(state)).toBe(39)

    state = earn(state, now, 'workout')

    expect(balance(state)).toBe(40)
    expect(creditedOn(state, '2026-07-28')).toBe(1)
    expect(expiredOn(state, '2026-07-28')).toBe(1)
    expect(getDay(state, '2026-07-28').tasks.workout).toBeDefined()
  })
})

describe('§11.3 – Stufe 1 nur einmal pro App-Tag', () => {
  it('sperrt den zweiten Versuch mit Grund', () => {
    const now = at('2026-07-28 21:00')
    let state = seedBalance(fresh(), 10, '2026-07-28')
    state = unwrap(redeem(state, 's1_beer', now))

    const gate = canRedeem(state, 's1_sweets', now)
    expect(gate.allowed).toBe(false)
    if (!gate.allowed) {
      expect(gate.code).toBe('tier1_day_limit')
      expect(gate.reason).toBe('Heute schon eine kleine Freischaltung eingelöst.')
    }
  })
})

describe('§11.4 – Stufe 2 zweimal pro Woche', () => {
  it('sperrt die dritte bis Montag 04:00', () => {
    let state = seedBalance(fresh(), 40, '2026-07-28')
    state = unwrap(redeem(state, 's2_beers', at('2026-07-28 21:00')))
    state = unwrap(redeem(state, 's2_sweets_night', at('2026-07-30 21:00')))

    expectBlocked(redeem(state, 's2_extra_portion', at('2026-08-01 21:00')), 'tier2_week_limit')
    expectBlocked(redeem(state, 's2_extra_portion', at('2026-08-03 03:59')), 'tier2_week_limit')
    expect(canRedeem(state, 's2_extra_portion', at('2026-08-03 04:00')).allowed).toBe(true)
  })
})

describe('§11.5 – freie Nachtmahlzeit mit gesetztem Haken', () => {
  const now = at('2026-07-28 21:00')

  it('lehnt bei Konto 5 ab: 5 − 5 − 1 < 0', () => {
    let state = seedBalance(fresh(), 4, '2026-07-28')
    state = earn(state, now, 'night_meal_list')
    expect(balance(state)).toBe(5)
    expectBlocked(redeem(state, 's2_free_night_meal', now), 'insufficient_points')
  })

  it('klappt bei Konto 6, entfernt den Haken und sperrt die Aufgabe', () => {
    let state = seedBalance(fresh(), 5, '2026-07-28')
    state = earn(state, now, 'night_meal_list')
    expect(balance(state)).toBe(6)

    state = unwrap(redeem(state, 's2_free_night_meal', now))

    expect(balance(state)).toBe(0)
    expect(getDay(state, '2026-07-28').tasks.night_meal_list).toBeUndefined()
    expectBlocked(checkTask(state, 'night_meal_list', now), 'night_meal_locked')
  })
})

describe('§11.6 – App-Tag-Grenze', () => {
  it('legt einen Eintrag um 01:30 auf den Vortag', () => {
    const state = earn(fresh(), at('2026-07-29 01:30'), 'night_meal_list')
    expect(getDay(state, '2026-07-28').tasks.night_meal_list).toBeDefined()
  })

  it('beginnt um 04:01 einen frischen Tag', () => {
    let state = earn(fresh(), at('2026-07-29 01:30'), 'night_meal_list')
    state = earn(state, at('2026-07-29 04:01'), 'night_meal_list')

    expect(creditedOn(state, '2026-07-28')).toBe(1)
    expect(creditedOn(state, '2026-07-29')).toBe(1)
    expect(balance(state)).toBe(2)
  })
})

describe('§11.7 – vergangene Tage sind read-only', () => {
  it('bietet keinen Weg, einen alten Tag zu ändern', () => {
    // Sämtliche Mutationen leiten ihren App-Tag aus "jetzt" ab. Ein
    // vergangenes Datum lässt sich gar nicht erst übergeben.
    const state = earn(fresh(), at('2026-07-28 20:00'), 'workout')

    expectBlocked(uncheckTask(state, 'workout', at('2026-07-30 20:00')), 'not_checked')
    expect(getDay(state, '2026-07-28').tasks.workout?.pointsCredited).toBe(2)
  })

  it('legt einen neuen Haken immer auf den heutigen Tag', () => {
    let state = earn(fresh(), at('2026-07-28 20:00'), 'workout')
    state = earn(state, at('2026-07-30 20:00'), 'workout')

    expect(creditedOn(state, '2026-07-28')).toBe(2)
    expect(creditedOn(state, '2026-07-29')).toBe(0)
    expect(creditedOn(state, '2026-07-30')).toBe(2)
  })
})

describe('§11.8 – Backup', () => {
  it('Export, Löschen, Import stellt den Zustand exakt wieder her', () => {
    const now = at('2026-07-28 22:00')
    let before = seedBalance(fresh(), 20, '2026-07-20')
    before = earn(before, at('2026-07-27 20:00'), 'steps_6k', 'anchor_meal')
    before = earn(before, at('2026-07-28 20:00'), 'steps_6k', 'anchor_meal', 'workout')
    before = unwrap(redeem(before, 's1_beer', at('2026-07-28 21:00')))

    const exported = serializeBackup(before, now)

    // "Alle Daten löschen" – der Zustand ist danach wieder jungfräulich.
    expect(balance(fresh())).toBe(0)

    const restored = unwrap(parseBackupJson(exported))

    expect(restored).toEqual(before)
    expect(balance(restored)).toBe(balance(before))
    expect(computeStreak(restored, now)).toBe(computeStreak(before, now))
  })
})

describe('§11.9 – Undo innerhalb von 5 Minuten', () => {
  it('stellt Punkte und Limits wieder her', () => {
    const now = at('2026-07-28 21:00')
    let state = seedBalance(fresh(), 40, '2026-07-28')
    state = unwrap(redeem(state, 's2_beers', now))
    state = unwrap(redeem(state, 's2_sweets_night', now))
    expect(balance(state)).toBe(30)
    expectBlocked(redeem(state, 's2_extra_portion', now), 'tier2_week_limit')

    state = unwrap(undoRedemption(state, 2, at('2026-07-28 21:04')))

    expect(balance(state)).toBe(35)
    expect(canRedeem(state, 's2_extra_portion', now).allowed).toBe(true)
  })

  it('bietet nach 5 Minuten kein Undo mehr an', () => {
    const now = at('2026-07-28 21:00')
    let state = seedBalance(fresh(), 10, '2026-07-28')
    state = unwrap(redeem(state, 's1_beer', now))

    expect(undoRedemption(state, 1, at('2026-07-28 21:05')).ok).toBe(true) // Grenze inklusive
    expectBlocked(undoRedemption(state, 1, at('2026-07-28 21:06')), 'undo_window_closed')
    expect(balance(state)).toBe(8)
  })
})

describe('§11.10 – regelfreier Tag', () => {
  it('blendet Aufgaben aus und hält die Streak', () => {
    let state = fresh()
    state = earn(state, at('2026-07-27 20:00'), 'steps_6k', 'anchor_meal')
    state = unwrap(markFreeDay(state, at('2026-07-28 12:00')))

    expect(isFreeDay(state, '2026-07-28')).toBe(true)
    expectBlocked(checkTask(state, 'steps_6k', at('2026-07-28 20:00')), 'free_day')
    expectBlocked(redeem(state, 's1_beer', at('2026-07-28 20:00')), 'free_day')

    state = earn(state, at('2026-07-29 20:00'), 'steps_6k', 'anchor_meal')
    expect(computeStreak(state, at('2026-07-29 21:00'))).toBe(2)
  })
})
