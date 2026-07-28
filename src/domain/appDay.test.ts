import { describe, expect, it } from 'vitest'
import {
  addDays,
  daysBetween,
  formatLong,
  isSameWeek,
  nextDayBoundary,
  toAppDate,
  weekStartOf,
} from './appDay'
import { at } from './testkit'

describe('App-Tag-Grenze (§3.1)', () => {
  it('ordnet 01:30 dem Vortag zu', () => {
    expect(toAppDate(at('2026-07-29 01:30'))).toBe('2026-07-28')
  })

  it('ordnet 03:59 noch dem Vortag zu', () => {
    expect(toAppDate(at('2026-07-29 03:59'))).toBe('2026-07-28')
  })

  it('startet den neuen Tag um 04:00', () => {
    expect(toAppDate(at('2026-07-29 04:00'))).toBe('2026-07-29')
  })

  it('ordnet den Nachmittag dem Kalendertag zu', () => {
    expect(toAppDate(at('2026-07-28 15:00'))).toBe('2026-07-28')
  })

  it('hält die Grenze über den Monatswechsel', () => {
    expect(toAppDate(at('2026-08-01 02:00'))).toBe('2026-07-31')
  })

  it('hält die Grenze über den Jahreswechsel', () => {
    expect(toAppDate(at('2027-01-01 03:00'))).toBe('2026-12-31')
  })
})

describe('Zeitumstellung', () => {
  // Wäre die Grenze über "Zeitpunkt minus 4h" gerechnet, läge 04:01 in der
  // Umstellungsnacht fälschlich noch im Vortag.
  it('hält die Grenze in der Nacht der Sommerzeit-Umstellung', () => {
    expect(toAppDate(at('2026-03-29 03:59'))).toBe('2026-03-28')
    expect(toAppDate(at('2026-03-29 04:01'))).toBe('2026-03-29')
  })

  it('hält die Grenze in der Nacht der Winterzeit-Umstellung', () => {
    expect(toAppDate(at('2026-10-25 03:59'))).toBe('2026-10-24')
    expect(toAppDate(at('2026-10-25 04:01'))).toBe('2026-10-25')
  })

  it('zählt Tage über die Umstellung hinweg korrekt', () => {
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29')
    expect(addDays('2026-10-24', 1)).toBe('2026-10-25')
    expect(daysBetween('2026-03-01', '2026-04-01')).toBe(31)
  })
})

describe('App-Woche (§3.4)', () => {
  it('legt den Wochenstart auf Montag', () => {
    expect(weekStartOf('2026-07-28')).toBe('2026-07-27') // Dienstag -> Montag
    expect(weekStartOf('2026-07-27')).toBe('2026-07-27') // Montag
    expect(weekStartOf('2026-08-02')).toBe('2026-07-27') // Sonntag
  })

  it('zieht die Nacht auf Montag noch zur alten Woche', () => {
    // 03:00 am Montag gehört zum App-Tag Sonntag, also zur Vorwoche.
    const sundayNight = toAppDate(at('2026-08-03 03:00'))
    expect(sundayNight).toBe('2026-08-02')
    expect(weekStartOf(sundayNight)).toBe('2026-07-27')
  })

  it('startet die neue Woche Montag um 04:00', () => {
    const mondayMorning = toAppDate(at('2026-08-03 04:00'))
    expect(mondayMorning).toBe('2026-08-03')
    expect(weekStartOf(mondayMorning)).toBe('2026-08-03')
  })

  it('vergleicht Wochen', () => {
    expect(isSameWeek('2026-07-27', '2026-08-02')).toBe(true)
    expect(isSameWeek('2026-08-02', '2026-08-03')).toBe(false)
  })
})

describe('Tageswechsel-Grenze (§6.5)', () => {
  it('zeigt auf die nächste 04:00', () => {
    expect(nextDayBoundary(at('2026-07-28 22:00'))).toEqual(at('2026-07-29 04:00'))
    expect(nextDayBoundary(at('2026-07-29 01:30'))).toEqual(at('2026-07-29 04:00'))
    expect(nextDayBoundary(at('2026-07-29 04:00'))).toEqual(at('2026-07-30 04:00'))
  })
})

describe('Anzeige', () => {
  it('formatiert deutsch', () => {
    expect(formatLong('2026-07-28')).toBe('Dienstag, 28. Juli')
  })
})
