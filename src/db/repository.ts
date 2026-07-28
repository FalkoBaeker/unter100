// Brücke zwischen dem reinen AppState der Domäne und IndexedDB.

import { SETTINGS_KEY, type SettingsRow, type Unter100Db } from './database'
import { createInitialState } from '../domain/state'
import type { AppState, Day } from '../domain/types'

export async function loadState(database: Unter100Db): Promise<AppState> {
  const [settingsRow, days, redemptions, weights] = await Promise.all([
    database.settings.get(SETTINGS_KEY),
    database.days.toArray(),
    database.redemptions.toArray(),
    database.weights.toArray(),
  ])

  if (!settingsRow) return createInitialState()

  const { key: _key, ...settings } = settingsRow
  const byDate: Record<string, Day> = {}
  for (const day of days) byDate[day.appDate] = day

  return { settings, days: byDate, redemptions, weights }
}

/**
 * Schreibt den kompletten Zustand in einer Transaktion.
 *
 * Bewusst "leeren und neu schreiben" statt Deltas: Mutationen können Records
 * auch löschen (Haken entfernen, Regelfrei zurücknehmen), und bei einem
 * einzelnen Nutzer mit ein paar tausend winzigen Records ist der Unterschied
 * nicht messbar. Dafür kann nichts auseinanderlaufen.
 */
export async function persistState(database: Unter100Db, state: AppState): Promise<void> {
  const settingsRow: SettingsRow = { key: SETTINGS_KEY, ...state.settings }

  await database.transaction(
    'rw',
    [database.settings, database.days, database.redemptions, database.weights],
    async () => {
      await Promise.all([
        database.days.clear(),
        database.redemptions.clear(),
        database.weights.clear(),
      ])
      await Promise.all([
        database.settings.put(settingsRow),
        database.days.bulkPut(Object.values(state.days)),
        database.redemptions.bulkPut(state.redemptions),
        database.weights.bulkPut(state.weights),
      ])
    },
  )
}

export async function clearAll(database: Unter100Db): Promise<void> {
  await database.transaction(
    'rw',
    [database.settings, database.days, database.redemptions, database.weights],
    async () => {
      await Promise.all([
        database.settings.clear(),
        database.days.clear(),
        database.redemptions.clear(),
        database.weights.clear(),
      ])
    },
  )
}

/**
 * Bittet den Browser, die Daten nicht bei Speicherdruck zu räumen (§2).
 * Scheitert stillschweigend – die App funktioniert auch ohne.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false
  try {
    if (await navigator.storage.persisted()) return true
    return await navigator.storage.persist()
  } catch {
    return false
  }
}
