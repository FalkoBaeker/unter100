import { describe, expect, it } from 'vitest'
import { checkTask } from './ledger'
import { canRedeem, effectiveCost, redeem, undoRedemption, undoableRedemptions } from './redeem'
import { balance, getDay, tierCountInWeekOf } from './selectors'
import { at, earn, expectBlocked, fresh, seedBalance, unwrap } from './testkit'

const NOW = at('2026-07-28 21:00') // Dienstag
const TODAY = '2026-07-28'

describe('Kosten und Deckung (§3.4)', () => {
  it('lehnt ohne ausreichende Punkte ab', () => {
    const state = earn(fresh(), NOW, 'steps_6k')
    expectBlocked(redeem(state, 's1_beer', NOW), 'insufficient_points')
  })

  it('nennt die fehlenden Punkte im Klartext', () => {
    const state = earn(fresh(), NOW, 'steps_6k')
    const gate = canRedeem(state, 's3_pizza', NOW)
    expect(gate.allowed).toBe(false)
    if (!gate.allowed) expect(gate.reason).toBe('Noch 24 Punkte bis dahin.')
  })

  it('bucht die Kosten ab', () => {
    let state = seedBalance(fresh(), 30, TODAY)
    state = unwrap(redeem(state, 's3_mcmenu', NOW))
    expect(balance(state)).toBe(10)
  })
})

describe('Tageslimit Stufe 1 (§11.3)', () => {
  it('lässt genau eine kleine Freischaltung pro App-Tag zu', () => {
    let state = seedBalance(fresh(), 10, TODAY)
    state = unwrap(redeem(state, 's1_beer', NOW))
    expectBlocked(redeem(state, 's1_chips', NOW), 'tier1_day_limit')
  })

  it('gibt am nächsten App-Tag wieder frei', () => {
    let state = seedBalance(fresh(), 10, TODAY)
    state = unwrap(redeem(state, 's1_beer', NOW))
    const tomorrow = at('2026-07-29 21:00')
    expect(canRedeem(state, 's1_chips', tomorrow).allowed).toBe(true)
  })

  it('sperrt noch um 03:00 der Folgenacht, weil der App-Tag läuft', () => {
    let state = seedBalance(fresh(), 10, TODAY)
    state = unwrap(redeem(state, 's1_beer', NOW))
    expectBlocked(redeem(state, 's1_chips', at('2026-07-29 03:00')), 'tier1_day_limit')
  })
})

describe('Wochenlimits (§6.6)', () => {
  it('lässt zwei Stufe-2-Einlösungen pro Woche zu, die dritte nicht', () => {
    let state = seedBalance(fresh(), 30, TODAY)
    state = unwrap(redeem(state, 's2_beers', NOW))
    state = unwrap(redeem(state, 's2_sweets_night', at('2026-07-29 21:00')))
    expect(tierCountInWeekOf(state, TODAY, 2)).toBe(2)
    expectBlocked(redeem(state, 's2_extra_portion', at('2026-07-30 21:00')), 'tier2_week_limit')
  })

  it('gibt Montag um 04:00 wieder frei', () => {
    let state = seedBalance(fresh(), 40, TODAY)
    state = unwrap(redeem(state, 's2_beers', NOW))
    state = unwrap(redeem(state, 's2_sweets_night', at('2026-07-29 21:00')))

    // Sonntagnacht 03:00 gehört noch zur alten Woche.
    expectBlocked(redeem(state, 's2_extra_portion', at('2026-08-03 03:00')), 'tier2_week_limit')
    // Montag 04:00 beginnt die neue.
    expect(canRedeem(state, 's2_extra_portion', at('2026-08-03 04:00')).allowed).toBe(true)
  })

  it('lässt eine Stufe-3-Einlösung pro Woche zu', () => {
    let state = seedBalance(fresh(), 40, TODAY)
    state = unwrap(redeem(state, 's3_mcmenu', NOW))
    expectBlocked(redeem(state, 's3_pizza', at('2026-07-30 21:00')), 'tier3_week_limit')
  })

  it('zählt die Stufen getrennt', () => {
    let state = seedBalance(fresh(), 40, TODAY)
    state = unwrap(redeem(state, 's2_beers', NOW))
    state = unwrap(redeem(state, 's3_mcmenu', NOW))
    expect(canRedeem(state, 's1_beer', NOW).allowed).toBe(true)
  })
})

describe('Sonderfall freie Nachtmahlzeit (§6.7, §11.5)', () => {
  it('lehnt bei Konto 5 mit gesetztem Haken ab', () => {
    let state = seedBalance(fresh(), 4, TODAY)
    state = earn(state, NOW, 'night_meal_list') // Konto 5
    expect(balance(state)).toBe(5)
    expect(effectiveCost(state, 's2_free_night_meal', NOW)).toBe(6)
    expectBlocked(redeem(state, 's2_free_night_meal', NOW), 'insufficient_points')
  })

  it('klappt bei Konto 6, entfernt den Haken und sperrt die Aufgabe', () => {
    let state = seedBalance(fresh(), 5, TODAY)
    state = earn(state, NOW, 'night_meal_list') // Konto 6
    expect(balance(state)).toBe(6)

    state = unwrap(redeem(state, 's2_free_night_meal', NOW))

    expect(balance(state)).toBe(0)
    expect(getDay(state, TODAY).tasks.night_meal_list).toBeUndefined()
    expect(getDay(state, TODAY).nightMealLocked).toBe(true)
    expectBlocked(checkTask(state, 'night_meal_list', NOW), 'night_meal_locked')
  })

  it('kostet ohne gesetzten Haken nur die 5 Punkte', () => {
    let state = seedBalance(fresh(), 5, TODAY)
    expect(effectiveCost(state, 's2_free_night_meal', NOW)).toBe(5)
    state = unwrap(redeem(state, 's2_free_night_meal', NOW))
    expect(balance(state)).toBe(0)
    expect(getDay(state, TODAY).nightMealLocked).toBe(true)
  })

  it('zieht keinen Punkt ab, wenn er am Deckel verfallen war', () => {
    let state = seedBalance(fresh(), 40, TODAY)
    state = earn(state, NOW, 'night_meal_list') // verfällt, Konto bleibt 40
    expect(balance(state)).toBe(40)
    expect(effectiveCost(state, 's2_free_night_meal', NOW)).toBe(5)

    state = unwrap(redeem(state, 's2_free_night_meal', NOW))
    expect(balance(state)).toBe(35)
  })

  it('sperrt die zweite Portion von der Liste mit', () => {
    let state = seedBalance(fresh(), 10, TODAY)
    state = unwrap(redeem(state, 's2_free_night_meal', NOW))
    expectBlocked(redeem(state, 's1_second_night', NOW), 'night_meal_locked')
  })

  it('lässt andere kleine Freischaltungen unberührt', () => {
    let state = seedBalance(fresh(), 10, TODAY)
    state = unwrap(redeem(state, 's2_free_night_meal', NOW))
    expect(canRedeem(state, 's1_beer', NOW).allowed).toBe(true)
  })

  it('lässt sich am selben Tag nicht zweimal einlösen', () => {
    let state = seedBalance(fresh(), 20, TODAY)
    state = unwrap(redeem(state, 's2_free_night_meal', NOW))
    expectBlocked(redeem(state, 's2_free_night_meal', NOW), 'night_meal_locked')
  })
})

describe('Undo innerhalb von 5 Minuten (§3.4, §11.9)', () => {
  it('gibt Punkte und Tageslimit zurück', () => {
    let state = seedBalance(fresh(), 10, TODAY)
    state = unwrap(redeem(state, 's1_beer', NOW))
    expect(balance(state)).toBe(8)

    state = unwrap(undoRedemption(state, 1, at('2026-07-28 21:04')))

    expect(balance(state)).toBe(10)
    expect(canRedeem(state, 's1_chips', NOW).allowed).toBe(true)
  })

  it('gibt das Wochenlimit zurück', () => {
    let state = seedBalance(fresh(), 40, TODAY)
    state = unwrap(redeem(state, 's2_beers', NOW))
    state = unwrap(redeem(state, 's2_sweets_night', NOW))
    expectBlocked(redeem(state, 's2_extra_portion', NOW), 'tier2_week_limit')

    state = unwrap(undoRedemption(state, 2, at('2026-07-28 21:03')))
    expect(tierCountInWeekOf(state, TODAY, 2)).toBe(1)
    expect(canRedeem(state, 's2_extra_portion', NOW).allowed).toBe(true)
  })

  it('ist nach Ablauf des Fensters zu', () => {
    let state = seedBalance(fresh(), 10, TODAY)
    state = unwrap(redeem(state, 's1_beer', NOW))
    expectBlocked(undoRedemption(state, 1, at('2026-07-28 21:06')), 'undo_window_closed')
    expect(balance(state)).toBe(8)
  })

  it('lässt sich nicht zweimal zurücknehmen', () => {
    let state = seedBalance(fresh(), 10, TODAY)
    state = unwrap(redeem(state, 's1_beer', NOW))
    state = unwrap(undoRedemption(state, 1, at('2026-07-28 21:01')))
    expectBlocked(undoRedemption(state, 1, at('2026-07-28 21:02')), 'already_undone')
  })

  it('stellt bei der freien Nachtmahlzeit den Haken wieder her', () => {
    let state = seedBalance(fresh(), 5, TODAY)
    state = earn(state, NOW, 'night_meal_list')
    state = unwrap(redeem(state, 's2_free_night_meal', NOW))
    expect(balance(state)).toBe(0)

    state = unwrap(undoRedemption(state, 1, at('2026-07-28 21:02')))

    expect(balance(state)).toBe(6)
    expect(getDay(state, TODAY).tasks.night_meal_list).toBeDefined()
    expect(getDay(state, TODAY).nightMealLocked).toBe(false)
  })

  it('funktioniert über die 04:00-Grenze hinweg', () => {
    let state = seedBalance(fresh(), 10, TODAY)
    state = unwrap(redeem(state, 's1_beer', at('2026-07-29 03:58')))
    expect(state.redemptions[0]?.appDate).toBe(TODAY)

    // Der Undo greift auf den Vortag zurück – die einzige erlaubte
    // rückwirkende Schreiboperation (§6.4).
    state = unwrap(undoRedemption(state, 1, at('2026-07-29 04:01')))
    expect(balance(state)).toBe(10)
  })

  it('bietet jede Einlösung an, deren Fenster noch offen ist', () => {
    let state = seedBalance(fresh(), 30, TODAY)
    state = unwrap(redeem(state, 's1_beer', at('2026-07-28 20:58')))
    state = unwrap(redeem(state, 's2_beers', at('2026-07-28 21:00')))

    // Beide liegen im Fenster – nicht nur die jüngste.
    expect(undoableRedemptions(state, at('2026-07-28 21:02')).map((r) => r.unlockId)).toEqual([
      's2_beers',
      's1_beer',
    ])
    // Die ältere fällt zuerst heraus.
    expect(undoableRedemptions(state, at('2026-07-28 21:04')).map((r) => r.unlockId)).toEqual([
      's2_beers',
    ])
    expect(undoableRedemptions(state, at('2026-07-28 21:30'))).toEqual([])
  })
})
