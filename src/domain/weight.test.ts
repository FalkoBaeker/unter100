import { describe, expect, it } from 'vitest'
import { weeklyTrend } from './selectors'
import { at, expectBlocked, fresh, unwrap } from './testkit'
import type { AppState } from './types'
import {
  averageWeeklyLoss,
  distanceToGoal,
  goalProgress,
  recordWeight,
  removeWeight,
  trendHint,
} from './weight'

function weighIn(state: AppState, date: string, kg: number): AppState {
  return unwrap(recordWeight(state, kg, at(`${date} 08:00`)))
}

describe('Gewicht erfassen (§6.9)', () => {
  it('rundet auf eine Nachkommastelle', () => {
    const state = weighIn(fresh(), '2026-07-27', 108.46)
    expect(state.weights[0]?.kg).toBe(108.5)
  })

  it('validiert den Bereich', () => {
    expectBlocked(recordWeight(fresh(), 39.9, at('2026-07-27 08:00')), 'invalid_weight')
    expectBlocked(recordWeight(fresh(), 250.1, at('2026-07-27 08:00')), 'invalid_weight')
    expect(recordWeight(fresh(), 40, at('2026-07-27 08:00')).ok).toBe(true)
  })

  it('friert die App-Woche ein', () => {
    const state = weighIn(fresh(), '2026-07-30', 108)
    expect(state.weights[0]?.weekStart).toBe('2026-07-27')
  })

  it('ordnet eine Wiegung um 02:00 noch dem Vortag zu', () => {
    const state = unwrap(recordWeight(fresh(), 108, at('2026-08-03 02:00')))
    expect(state.weights[0]?.appDate).toBe('2026-08-02')
    expect(state.weights[0]?.weekStart).toBe('2026-07-27')
  })

  it('überschreibt einen zweiten Eintrag am selben Tag', () => {
    let state = weighIn(fresh(), '2026-07-27', 108)
    state = weighIn(state, '2026-07-27', 107.8)
    expect(state.weights).toHaveLength(1)
    expect(state.weights[0]?.kg).toBe(107.8)
  })
})

describe('Trendkurve (§3.6)', () => {
  it('nimmt pro Woche den ersten Eintrag', () => {
    let state = fresh()
    state = weighIn(state, '2026-07-27', 108) // Montag
    state = weighIn(state, '2026-07-30', 107) // gleiche Woche, später
    state = weighIn(state, '2026-08-03', 106) // neue Woche

    const trend = weeklyTrend(state)
    expect(trend.map((w) => w.kg)).toEqual([108, 106])
    expect(state.weights).toHaveLength(3) // gespeichert bleibt alles
  })

  it('rechnet den Abstand zum Ziel', () => {
    const state = weighIn(fresh(), '2026-07-27', 107.1)
    expect(distanceToGoal(state)).toBe(7.2)
  })

  it('liefert ohne Eintrag keinen Abstand', () => {
    expect(distanceToGoal(fresh())).toBeUndefined()
  })
})

describe('Wiegelücken (Regression)', () => {
  it('teilt durch die vergangenen Wochen, nicht durch die Anzahl der Einträge', () => {
    let state = weighIn(fresh(), '2026-06-01', 108)
    // Zwei Wochen nicht gewogen, dann 1,5 kg weniger: das sind 0,5 kg pro
    // Woche, nicht 1,5 – sonst käme fälschlich "schneller als geplant".
    state = weighIn(state, '2026-06-22', 106.5)

    expect(averageWeeklyLoss(state, 3)).toBeCloseTo(0.5, 5)
    expect(trendHint(state)?.kind).not.toBe('fast')
  })

  it('liefert nichts, solange die Historie kürzer ist als das Fenster', () => {
    let state = weighIn(fresh(), '2026-06-01', 108)
    state = weighIn(state, '2026-06-08', 107)
    expect(averageWeeklyLoss(state, 4)).toBeUndefined()
  })

  it('rechnet über das Fenster, auch wenn dazwischen Wochen fehlen', () => {
    let state = weighIn(fresh(), '2026-06-01', 110)
    state = weighIn(state, '2026-06-15', 108)
    state = weighIn(state, '2026-06-29', 106)
    // 4 Wochen Spanne, 4 kg runter.
    expect(averageWeeklyLoss(state, 4)).toBeCloseTo(1, 5)
  })
})

describe('Einträge löschen', () => {
  it('entfernt einen vertippten Messwert', () => {
    let state = weighIn(fresh(), '2026-06-01', 108)
    state = weighIn(state, '2026-06-08', 150) // vertippt
    expect(weeklyTrend(state)).toHaveLength(2)

    state = unwrap(removeWeight(state, '2026-06-08'))

    expect(weeklyTrend(state)).toHaveLength(1)
    expect(distanceToGoal(state)).toBe(8.1)
  })

  it('meldet unbekannte Einträge', () => {
    expectBlocked(removeWeight(fresh(), '2026-06-08'), 'unknown_weight')
  })
})

describe('Fortschritt zum Ziel', () => {
  it('rechnet Start, aktuell und Ziel zusammen', () => {
    const state = weighIn(fresh(), '2026-06-01', 105)
    const progress = goalProgress(state)

    // Start 110, Ziel 99,9 – also 10,1 kg Strecke, davon 5 geschafft.
    expect(progress?.lostKg).toBe(5)
    expect(progress?.totalKg).toBe(10.1)
    expect(progress?.fraction).toBeCloseTo(5 / 10.1, 5)
  })

  it('deckelt bei erreichtem Ziel', () => {
    const state = weighIn(fresh(), '2026-06-01', 95)
    expect(goalProgress(state)?.fraction).toBe(1)
  })

  it('liefert ohne Eintrag nichts', () => {
    expect(goalProgress(fresh())).toBeUndefined()
  })
})

describe('Zielkorridor-Hinweise (§3.6)', () => {
  function weeks(state: AppState, values: number[]): AppState {
    const dates = ['2026-06-01', '2026-06-08', '2026-06-15', '2026-06-22', '2026-06-29', '2026-07-06']
    return values.reduce((s, kg, i) => weighIn(s, dates[i] ?? '2026-07-13', kg), state)
  }

  it('rechnet den Wochenschnitt', () => {
    const state = weeks(fresh(), [110, 109, 108, 107, 106])
    expect(averageWeeklyLoss(state, 4)).toBe(1)
  })

  it('braucht genug Datenpunkte', () => {
    const state = weeks(fresh(), [110, 109])
    expect(averageWeeklyLoss(state, 4)).toBeUndefined()
    expect(trendHint(state)).toBeUndefined()
  })

  it('warnt dezent bei mehr als 0,7 kg pro Woche', () => {
    const state = weeks(fresh(), [110, 109, 108, 107, 106])
    expect(trendHint(state)?.kind).toBe('fast')
  })

  it('schweigt im Zielkorridor', () => {
    const state = weeks(fresh(), [110, 109.5, 109, 108.5, 108])
    expect(trendHint(state)).toBeUndefined()
  })

  it('weist bei Stagnation auf die Leiter hin', () => {
    const state = weeks(fresh(), [108, 107.9, 107.9, 107.8])
    expect(trendHint(state)?.kind).toBe('slow')
  })
})
