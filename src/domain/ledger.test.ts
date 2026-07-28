import { describe, expect, it } from 'vitest'
import { checkTask, toggleTask, uncheckTask } from './ledger'
import { redeem } from './redeem'
import { POINT_CAP } from './rules'
import { balance, creditedOn, expiredOn, getDay } from './selectors'
import { at, earn, expectBlocked, fresh, seedBalance, unwrap } from './testkit'

const NOW = at('2026-07-28 20:00')
const TODAY = '2026-07-28'

describe('Punkte verdienen (§3.2)', () => {
  it('schreibt die Punktwerte des Regelwerks gut', () => {
    let state = fresh()
    state = earn(state, NOW, 'steps_6k')
    expect(balance(state)).toBe(1)
    state = earn(state, NOW, 'anchor_meal')
    expect(balance(state)).toBe(2)
    state = earn(state, NOW, 'night_meal_list')
    expect(balance(state)).toBe(3)
    state = earn(state, NOW, 'workout')
    expect(balance(state)).toBe(5)
    state = earn(state, NOW, 'steps_10k')
    expect(balance(state)).toBe(6)
  })

  it('deckelt einen Tag bei 6 Punkten', () => {
    const state = earn(fresh(), NOW, 'steps_6k', 'anchor_meal', 'night_meal_list', 'workout', 'steps_10k')
    expect(creditedOn(state, TODAY)).toBe(6)
  })

  it('lehnt doppeltes Abhaken ab', () => {
    const state = earn(fresh(), NOW, 'workout')
    expectBlocked(checkTask(state, 'workout', NOW), 'already_checked')
  })
})

describe('Schritt-Kopplung (§6.3)', () => {
  it('hakt steps_6k beim Bonus automatisch mit ab', () => {
    const state = earn(fresh(), NOW, 'steps_10k')
    expect(getDay(state, TODAY).tasks.steps_6k).toBeDefined()
    expect(balance(state)).toBe(2)
  })

  it('nimmt den Bonus beim Abwählen der Basis mit', () => {
    const state = earn(fresh(), NOW, 'steps_10k')
    const after = unwrap(uncheckTask(state, 'steps_6k', NOW))
    expect(getDay(after, TODAY).tasks.steps_10k).toBeUndefined()
    expect(balance(after)).toBe(0)
  })

  it('lässt den Bonus einzeln abwählen', () => {
    const state = earn(fresh(), NOW, 'steps_10k')
    const after = unwrap(uncheckTask(state, 'steps_10k', NOW))
    expect(getDay(after, TODAY).tasks.steps_6k).toBeDefined()
    expect(balance(after)).toBe(1)
  })
})

describe('40er-Deckel (§3.3, §6.1)', () => {
  it('hält bei genau 40 an', () => {
    let state = seedBalance(fresh(), 39, TODAY)
    state = earn(state, NOW, 'steps_6k')
    expect(balance(state)).toBe(POINT_CAP)
  })

  it('teilt eine Aufgabe am Deckel auf', () => {
    let state = seedBalance(fresh(), 39, TODAY)
    state = earn(state, NOW, 'workout')

    const entry = getDay(state, TODAY).tasks.workout
    expect(entry?.pointsCredited).toBe(1)
    expect(entry?.pointsExpired).toBe(1)
    expect(balance(state)).toBe(POINT_CAP)
    expect(expiredOn(state, TODAY)).toBe(1)
  })

  it('lässt am vollen Konto alles verfallen, der Haken bleibt', () => {
    let state = seedBalance(fresh(), 40, TODAY)
    state = earn(state, NOW, 'workout')

    const entry = getDay(state, TODAY).tasks.workout
    expect(entry).toBeDefined()
    expect(entry?.pointsCredited).toBe(0)
    expect(entry?.pointsExpired).toBe(2)
    expect(balance(state)).toBe(POINT_CAP)
  })

  it('verteilt die Restpunkte bei der Schritt-Kopplung an die Basis zuerst', () => {
    let state = seedBalance(fresh(), 39, TODAY)
    state = earn(state, NOW, 'steps_10k')

    const day = getDay(state, TODAY)
    expect(day.tasks.steps_6k?.pointsCredited).toBe(1)
    expect(day.tasks.steps_10k?.pointsCredited).toBe(0)
    expect(day.tasks.steps_10k?.pointsExpired).toBe(1)
    expect(balance(state)).toBe(POINT_CAP)
  })

  it('gibt beim Abwählen nur die gutgeschriebenen Punkte zurück', () => {
    let state = seedBalance(fresh(), 39, TODAY)
    state = earn(state, NOW, 'workout') // 1 gutgeschrieben, 1 verfallen
    const after = unwrap(uncheckTask(state, 'workout', NOW))
    expect(balance(after)).toBe(39)
  })

  it('gibt verfallene Punkte nicht nachträglich frei', () => {
    let state = seedBalance(fresh(), 40, TODAY)
    state = earn(state, NOW, 'workout') // beide Punkte verfallen
    state = unwrap(redeem(state, 's1_beer', NOW)) // Konto 38
    expect(balance(state)).toBe(38)
    // Der verfallene Punkt bleibt verfallen – er wandert nicht nach.
    expect(getDay(state, TODAY).tasks.workout?.pointsCredited).toBe(0)
  })
})

describe('Abwählen nach Ausgabe (§6.2)', () => {
  it('blockiert, wenn der Kontostand negativ würde', () => {
    let state = earn(fresh(), NOW, 'steps_6k', 'anchor_meal')
    state = unwrap(redeem(state, 's1_beer', NOW)) // Konto 0
    expectBlocked(uncheckTask(state, 'steps_6k', NOW), 'spent_points')
  })

  it('erlaubt das Abwählen, solange Deckung bleibt', () => {
    let state = earn(fresh(), NOW, 'steps_6k', 'anchor_meal', 'workout') // 4
    state = unwrap(redeem(state, 's1_beer', NOW)) // Konto 2
    const after = unwrap(uncheckTask(state, 'workout', NOW))
    expect(balance(after)).toBe(0)
  })

  it('prüft die Kopplung als Ganzes', () => {
    let state = earn(fresh(), NOW, 'steps_10k', 'anchor_meal') // 3
    state = unwrap(redeem(state, 's1_beer', NOW)) // Konto 1
    // steps_6k + steps_10k zusammen sind 2 Punkte, es ist aber nur 1 gedeckt.
    expectBlocked(uncheckTask(state, 'steps_6k', NOW), 'spent_points')
  })
})

describe('Kein Rückwirken (§6.4)', () => {
  it('bearbeitet immer nur den App-Tag von "jetzt"', () => {
    const state = earn(fresh(), NOW, 'workout')
    const twoDaysLater = at('2026-07-30 20:00')

    // Der Haken von vorgestern ist aus Sicht des neuen Tages nicht gesetzt –
    // es gibt keinen Weg, ihn zu erreichen.
    expectBlocked(uncheckTask(state, 'workout', twoDaysLater), 'not_checked')
    expect(getDay(state, TODAY).tasks.workout).toBeDefined()
  })

  it('legt einen Haken nach Mitternacht noch auf den alten Tag', () => {
    const state = earn(fresh(), at('2026-07-29 01:30'), 'night_meal_list')
    expect(getDay(state, TODAY).tasks.night_meal_list).toBeDefined()
    expect(getDay(state, '2026-07-29').tasks.night_meal_list).toBeUndefined()
  })
})

describe('toggleTask', () => {
  it('schaltet hin und her', () => {
    let state = unwrap(toggleTask(fresh(), 'anchor_meal', NOW))
    expect(balance(state)).toBe(1)
    state = unwrap(toggleTask(state, 'anchor_meal', NOW))
    expect(balance(state)).toBe(0)
  })
})
