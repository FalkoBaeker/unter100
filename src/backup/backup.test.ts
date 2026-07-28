import { describe, expect, it } from 'vitest'
import { markFreeDay } from '../domain/freeDay'
import { redeem } from '../domain/redeem'
import { balance } from '../domain/selectors'
import { SCHEMA_VERSION } from '../domain/state'
import { computeStreak } from '../domain/streak'
import { at, earn, expectBlocked, fresh, seedBalance, unwrap } from '../domain/testkit'
import { recordWeight } from '../domain/weight'
import type { AppState } from '../domain/types'
import { backupFilename, parseBackup, parseBackupJson, serializeBackup, toBackup } from './backup'

/** Ein Zustand mit allem, was gesichert werden muss. */
function richState(): AppState {
  // Die Vorgeschichte endet vor dem 20.07., damit sie den Tagen unten nicht
  // ins Gehege kommt.
  let state = seedBalance(fresh(), 20, '2026-07-20')
  state = earn(state, at('2026-07-27 20:00'), 'steps_6k', 'anchor_meal')
  state = unwrap(markFreeDay(state, at('2026-07-26 12:00')))
  state = earn(state, at('2026-07-28 20:00'), 'steps_10k', 'anchor_meal', 'night_meal_list')
  state = unwrap(redeem(state, 's2_free_night_meal', at('2026-07-28 21:00')))
  state = unwrap(redeem(state, 's1_beer', at('2026-07-28 21:30')))
  state = unwrap(recordWeight(state, 107.4, at('2026-07-27 08:00')))
  state.settings.targetWeightKg = 98.5
  state.settings.vacationFrom = '2026-08-10'
  state.settings.vacationTo = '2026-08-17'
  return state
}

describe('Export (§9)', () => {
  it('benennt die Datei nach dem App-Tag', () => {
    expect(backupFilename(at('2026-07-29 01:30'))).toBe('unter100-backup-2026-07-28.json')
  })

  it('schreibt Kennung und Schema-Version mit', () => {
    const backup = toBackup(richState(), at('2026-07-28 22:00'))
    expect(backup.app).toBe('unter100')
    expect(backup.schemaVersion).toBe(SCHEMA_VERSION)
  })
})

describe('§11.8 – Export, löschen, Import', () => {
  it('stellt den Zustand exakt wieder her', () => {
    const before = richState()
    const json = serializeBackup(before, at('2026-07-28 22:00'))

    const after = unwrap(parseBackupJson(json))

    expect(after).toEqual(before)
  })

  it('erhält Kontostand und Streak', () => {
    const before = richState()
    const now = at('2026-07-28 22:00')
    const after = unwrap(parseBackupJson(serializeBackup(before, now)))

    expect(balance(after)).toBe(balance(before))
    expect(computeStreak(after, now)).toBe(computeStreak(before, now))
  })

  it('erhält verfallene Punkte, Undo-Daten und Sperren', () => {
    let before = seedBalance(fresh(), 40, '2026-07-28')
    before = earn(before, at('2026-07-28 20:00'), 'workout') // beide Punkte verfallen
    before = unwrap(redeem(before, 's2_free_night_meal', at('2026-07-28 21:00')))

    const after = unwrap(parseBackupJson(serializeBackup(before, at('2026-07-28 22:00'))))

    expect(after.days['2026-07-28']?.tasks.workout?.pointsExpired).toBe(2)
    expect(after.days['2026-07-28']?.nightMealLocked).toBe(true)
    expect(after.redemptions[0]?.redeemedAt).toBe(before.redemptions[0]?.redeemedAt)
  })

  it('erhält den Urlaubsbereich', () => {
    const before = richState()
    const after = unwrap(parseBackupJson(serializeBackup(before, at('2026-07-28 22:00'))))
    expect(after.settings.vacationFrom).toBe('2026-08-10')
    expect(after.settings.vacationTo).toBe('2026-08-17')
  })
})

describe('Import-Validierung (§9)', () => {
  it('lehnt kaputtes JSON ab', () => {
    expectBlocked(parseBackupJson('{nope'), 'backup_unreadable')
  })

  it('lehnt fremde Dateien ab', () => {
    expectBlocked(parseBackup({ app: 'etwas-anderes', schemaVersion: 1 }), 'backup_foreign')
  })

  it('lehnt neuere Schema-Versionen ab', () => {
    const backup = toBackup(fresh(), at('2026-07-28 22:00'))
    expectBlocked(parseBackup({ ...backup, schemaVersion: SCHEMA_VERSION + 1 }), 'backup_too_new')
  })

  it('lehnt fehlende Abschnitte ab', () => {
    const backup = toBackup(fresh(), at('2026-07-28 22:00'))
    const { days: _days, ...withoutDays } = backup
    expectBlocked(parseBackup(withoutDays), 'backup_malformed')
  })

  it('lehnt beschädigte Tageseinträge ab', () => {
    const backup = toBackup(richState(), at('2026-07-28 22:00'))
    const broken = {
      ...backup,
      days: [{ appDate: '2026-07-28', tasks: { workout: { checkedAt: 'x' } } }],
    }
    expectBlocked(parseBackup(broken), 'backup_malformed')
  })

  it('lehnt doppelte Einlösungs-IDs ab', () => {
    const backup = toBackup(richState(), at('2026-07-28 22:00'))
    const first = backup.redemptions[0]
    expect(first).toBeDefined()
    expectBlocked(
      parseBackup({ ...backup, redemptions: [first, { ...first, appDate: '2026-07-27' }] }),
      'backup_inconsistent',
    )
  })

  it('lehnt negative Kosten ab', () => {
    const backup = toBackup(richState(), at('2026-07-28 22:00'))
    const broken = backup.redemptions.map((r) => ({ ...r, cost: -5 }))
    expectBlocked(parseBackup({ ...backup, redemptions: broken }), 'backup_inconsistent')
  })

  it('lehnt unbekannte Freischaltungen ab', () => {
    const backup = toBackup(richState(), at('2026-07-28 22:00'))
    const broken = backup.redemptions.map((r) => ({ ...r, unlockId: 's9_raumschiff' }))
    expectBlocked(parseBackup({ ...backup, redemptions: broken }), 'backup_inconsistent')
  })

  it('lehnt Gewichte außerhalb der Grenzen ab', () => {
    const backup = toBackup(richState(), at('2026-07-28 22:00'))
    const broken = backup.weights.map((w) => ({ ...w, kg: 900 }))
    expectBlocked(parseBackup({ ...backup, weights: broken }), 'backup_inconsistent')
  })

  it('lehnt eine falsche Wochenzuordnung ab', () => {
    const backup = toBackup(richState(), at('2026-07-28 22:00'))
    const broken = backup.weights.map((w) => ({ ...w, weekStart: '2020-01-06' }))
    expectBlocked(parseBackup({ ...backup, weights: broken }), 'backup_inconsistent')
  })

  it('lehnt eine kaputte Punktesumme ab', () => {
    const backup = toBackup(richState(), at('2026-07-28 22:00'))
    const broken = backup.days.map((day) =>
      day.tasks.workout
        ? { ...day, tasks: { ...day.tasks, workout: { ...day.tasks.workout, pointsCredited: 7 } } }
        : day,
    )
    expectBlocked(parseBackup({ ...backup, days: broken }), 'backup_inconsistent')
  })

  it('lehnt einen negativen Kontostand ab', () => {
    const backup = toBackup(richState(), at('2026-07-28 22:00'))
    // Alle verdienten Punkte entfernen, Ausgaben stehen lassen.
    expectBlocked(parseBackup({ ...backup, days: [] }), 'backup_inconsistent')
  })

  it('akzeptiert ein leeres, frisches Backup', () => {
    const state = unwrap(parseBackup(toBackup(fresh(), at('2026-07-28 22:00'))))
    expect(balance(state)).toBe(0)
    expect(state.settings.stepGoal).toBe(6000)
  })
})
