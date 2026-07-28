// Streak (§3.7). Rein kosmetisch: ohne jeden Einfluss auf Punkte oder Limits.

import { addDays, toAppDate } from './appDay'
import { isDayAchieved, isFreeDay } from './selectors'
import type { AppState } from './types'

const MAX_LOOKBACK_DAYS = 3650

/**
 * Zählt aufeinanderfolgende geschaffte Tage rückwärts.
 *
 * Der heutige Tag zählt nur, wenn er bereits geschafft ist – sonst würde die
 * Flamme jeden Morgen um 04:00 auf null fallen, obwohl nichts verloren ist.
 * Regelfreie Tage unterbrechen nicht und zählen nicht hoch (§3.7).
 */
export function computeStreak(state: AppState, now: Date): number {
  let cursor = toAppDate(now)
  if (!isDayAchieved(state, cursor)) cursor = addDays(cursor, -1)

  let streak = 0
  for (let guard = 0; guard < MAX_LOOKBACK_DAYS; guard += 1) {
    if (isFreeDay(state, cursor)) {
      cursor = addDays(cursor, -1)
      continue
    }
    if (!isDayAchieved(state, cursor)) break
    streak += 1
    cursor = addDays(cursor, -1)
  }
  return streak
}
