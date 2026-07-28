// IndexedDB-Schema (§5). Dexie liefert Migrationen und Transaktionen mit.

import Dexie, { type Table } from 'dexie'
import type { Day, Redemption, Settings, WeightEntry } from '../domain/types'

export const DB_NAME = 'unter100'
export const SETTINGS_KEY = 'main'

export type SettingsRow = Settings & { key: string }

export class Unter100Db extends Dexie {
  settings!: Table<SettingsRow, string>
  days!: Table<Day, string>
  redemptions!: Table<Redemption, number>
  weights!: Table<WeightEntry, string>

  constructor(name: string = DB_NAME) {
    super(name)
    // Neue Schema-Versionen kommen hier als weitere .version()-Blöcke dazu.
    this.version(1).stores({
      settings: 'key',
      days: 'appDate',
      redemptions: 'id, appDate, tier',
      weights: 'appDate, weekStart',
    })
  }
}

let instance: Unter100Db | undefined

export function db(): Unter100Db {
  instance ??= new Unter100Db()
  return instance
}
