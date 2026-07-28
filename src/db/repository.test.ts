import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { markFreeDay } from '../domain/freeDay'
import { uncheckTask } from '../domain/ledger'
import { redeem } from '../domain/redeem'
import { balance, getDay } from '../domain/selectors'
import { computeStreak } from '../domain/streak'
import { at, earn, fresh, seedBalance, unwrap } from '../domain/testkit'
import { recordWeight } from '../domain/weight'
import { Unter100Db } from './database'
import { clearAll, loadState, persistState } from './repository'

const dbs: Unter100Db[] = []
let counter = 0

function testDb(): Unter100Db {
  counter += 1
  const database = new Unter100Db(`unter100-test-${counter}`)
  dbs.push(database)
  return database
}

afterEach(async () => {
  while (dbs.length) {
    const database = dbs.pop()
    if (database) await database.delete()
  }
})

describe('Persistenz', () => {
  it('liefert den Startzustand für eine leere Datenbank', async () => {
    const state = await loadState(testDb())
    expect(state.settings.onboardingDone).toBe(false)
    expect(state.settings.stepGoal).toBe(6000)
    expect(balance(state)).toBe(0)
  })

  it('speichert und lädt einen vollständigen Zustand', async () => {
    const database = testDb()
    const now = at('2026-07-28 21:00')

    let before = seedBalance(fresh(), 20, '2026-07-20')
    before = earn(before, at('2026-07-27 20:00'), 'steps_6k', 'anchor_meal')
    before = earn(before, now, 'steps_10k', 'anchor_meal', 'night_meal_list')
    before = unwrap(redeem(before, 's2_free_night_meal', now))
    before = unwrap(recordWeight(before, 107.4, at('2026-07-27 08:00')))
    before.settings.onboardingDone = true

    await persistState(database, before)
    const after = await loadState(database)

    expect(after).toEqual(before)
    expect(balance(after)).toBe(balance(before))
    expect(computeStreak(after, now)).toBe(computeStreak(before, now))
  })

  it('entfernt gelöschte Records statt sie liegen zu lassen', async () => {
    const database = testDb()
    const now = at('2026-07-28 21:00')

    const withTask = earn(fresh(), now, 'workout')
    await persistState(database, withTask)
    expect(await database.days.count()).toBe(1)

    const withoutTask = unwrap(uncheckTask(withTask, 'workout', now))
    await persistState(database, withoutTask)

    const after = await loadState(database)
    expect(getDay(after, '2026-07-28').tasks.workout).toBeUndefined()
    expect(balance(after)).toBe(0)
  })

  it('entfernt einen zurückgenommenen regelfreien Tag', async () => {
    const database = testDb()
    const state = unwrap(markFreeDay(fresh(), at('2026-07-28 12:00')))
    await persistState(database, state)
    expect(await database.days.count()).toBe(1)

    await persistState(database, fresh())
    expect(await database.days.count()).toBe(0)
  })

  it('leert alle Stores', async () => {
    const database = testDb()
    let state = seedBalance(fresh(), 10, '2026-07-28')
    state = unwrap(redeem(state, 's1_beer', at('2026-07-28 21:00')))
    state = unwrap(recordWeight(state, 108, at('2026-07-27 08:00')))
    await persistState(database, state)

    await clearAll(database)

    expect(await database.days.count()).toBe(0)
    expect(await database.redemptions.count()).toBe(0)
    expect(await database.weights.count()).toBe(0)
    expect(await database.settings.count()).toBe(0)
    expect(balance(await loadState(database))).toBe(0)
  })
})
