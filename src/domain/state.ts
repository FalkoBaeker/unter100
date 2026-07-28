// Startzustand und Schema-Version.

import type { AppState, Settings } from './types'

export const SCHEMA_VERSION = 1

export const DEFAULT_SETTINGS: Settings = {
  startWeightKg: 110,
  targetWeightKg: 99.9,
  weighDay: 1, // Montag
  stepGoal: 6000,
  remindersEnabled: true,
  reminderEveningTime: '21:30',
  reminderMorningTime: '08:00',
  onboardingDone: false,
  schemaVersion: SCHEMA_VERSION,
}

export function createInitialState(): AppState {
  return {
    settings: { ...DEFAULT_SETTINGS },
    days: {},
    redemptions: [],
    weights: [],
  }
}
