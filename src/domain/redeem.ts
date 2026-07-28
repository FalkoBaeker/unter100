// Freischaltungen einlösen und zurücknehmen (§3.4, §6.6, §6.7).

import { toAppDate } from './appDay'
import { TIER1_PER_DAY, TIER2_PER_WEEK, TIER3_PER_WEEK, UNDO_WINDOW_MS, UNLOCKS } from './rules'
import { balance, getDay, isFreeDay, tierCountInWeekOf, tierCountOn } from './selectors'
import {
  ALLOWED,
  blocked,
  fail,
  succeed,
  type AppState,
  type Availability,
  type Redemption,
  type Result,
  type UnlockId,
} from './types'

/**
 * Zusatzkosten von s2_free_night_meal: der heute schon gutgeschriebene Punkt
 * für die Nachtliste wird mit abgebucht (§6.7). Bewusst der *gutgeschriebene*
 * Wert und nicht pauschal 1 – am Deckel kann der Punkt verfallen sein.
 */
function nightMealDebit(state: AppState, appDate: string, unlockId: UnlockId): number {
  if (unlockId !== 's2_free_night_meal') return 0
  return getDay(state, appDate).tasks.night_meal_list?.pointsCredited ?? 0
}

/** Gesamtkosten einer Einlösung inklusive Sonderfall – für Anzeige und Prüfung. */
export function effectiveCost(state: AppState, unlockId: UnlockId, now: Date): number {
  const appDate = toAppDate(now)
  return UNLOCKS[unlockId].cost + nightMealDebit(state, appDate, unlockId)
}

export function canRedeem(state: AppState, unlockId: UnlockId, now: Date): Availability {
  const appDate = toAppDate(now)
  const day = getDay(state, appDate)
  const unlock = UNLOCKS[unlockId]

  if (isFreeDay(state, appDate)) {
    return blocked('free_day', 'Heute ist regelfrei – keine Punkte, keine Einlösungen.')
  }

  // Regelwerk Teil 3: die zweite Portion kommt "von der Liste". Ohne Liste
  // gibt es nichts, wovon eine zweite Portion käme.
  if (unlockId === 's1_second_night' && day.nightMealLocked) {
    return blocked('night_meal_locked', 'Heute gibt es keine Nachtmahlzeit von der Liste.')
  }
  if (unlockId === 's2_free_night_meal' && day.nightMealLocked) {
    return blocked('night_meal_locked', 'Heute schon eingelöst.')
  }

  if (unlock.tier === 1 && tierCountOn(state, appDate, 1) >= TIER1_PER_DAY) {
    return blocked('tier1_day_limit', 'Heute schon eine kleine Freischaltung eingelöst.')
  }
  if (unlock.tier === 2 && tierCountInWeekOf(state, appDate, 2) >= TIER2_PER_WEEK) {
    return blocked('tier2_week_limit', 'Wochenlimit erreicht – wieder ab Montag.')
  }
  if (unlock.tier === 3 && tierCountInWeekOf(state, appDate, 3) >= TIER3_PER_WEEK) {
    return blocked('tier3_week_limit', 'Wochenlimit erreicht – wieder ab Montag.')
  }

  const missing = effectiveCost(state, unlockId, now) - balance(state)
  if (missing > 0) {
    const p = missing === 1 ? 'Punkt' : 'Punkte'
    return blocked('insufficient_points', `Noch ${missing} ${p} bis dahin.`)
  }

  return ALLOWED
}

function nextRedemptionId(state: AppState): number {
  return state.redemptions.reduce((max, r) => Math.max(max, r.id), 0) + 1
}

export function redeem(state: AppState, unlockId: UnlockId, now: Date): Result<AppState> {
  const gate = canRedeem(state, unlockId, now)
  if (!gate.allowed) return fail(gate)

  const appDate = toAppDate(now)
  const unlock = UNLOCKS[unlockId]
  const next = structuredClone(state)
  const day = (next.days[appDate] ??= { appDate, tasks: {}, freeDay: false, nightMealLocked: false })

  const redemption: Redemption = {
    id: nextRedemptionId(next),
    appDate,
    unlockId,
    tier: unlock.tier,
    cost: unlock.cost,
    redeemedAt: now.toISOString(),
  }

  if (unlockId === 's2_free_night_meal') {
    const revoked = day.tasks.night_meal_list
    if (revoked) {
      // Haken entfernen und Punkt abziehen; für das Undo exakt merken (§6.7).
      redemption.revokedNightMeal = revoked
      delete day.tasks.night_meal_list
    }
    day.nightMealLocked = true
  }

  next.redemptions.push(redemption)
  return succeed(next)
}

export function canUndo(state: AppState, redemptionId: number, now: Date): Availability {
  const redemption = state.redemptions.find((r) => r.id === redemptionId)
  if (!redemption) return blocked('unknown_redemption', 'Diese Einlösung gibt es nicht.')
  if (redemption.undoneAt) return blocked('already_undone', 'Schon zurückgenommen.')

  const elapsed = now.getTime() - new Date(redemption.redeemedAt).getTime()
  if (elapsed > UNDO_WINDOW_MS) {
    return blocked('undo_window_closed', 'Das Fenster zum Zurücknehmen ist zu.')
  }
  return ALLOWED
}

/**
 * Vollständiger Rollback (§11.9). Einzige rückwirkende Schreiboperation der
 * App (§6.4) – sie darf über die 04:00-Grenze hinweg den Vortag anfassen.
 *
 * Der Kontostand kann dabei kurzzeitig über 40 liegen, wenn zwischen Einlösen
 * und Undo Punkte verdient wurden. Das ist gewollt: der Deckel begrenzt das
 * Verdienen (§3.3), nicht die Rückerstattung. Der nächste Haken bekommt dann
 * schlicht 0 Punkte gutgeschrieben.
 */
export function undoRedemption(state: AppState, redemptionId: number, now: Date): Result<AppState> {
  const gate = canUndo(state, redemptionId, now)
  if (!gate.allowed) return fail(gate)

  const next = structuredClone(state)
  const redemption = next.redemptions.find((r) => r.id === redemptionId)
  if (!redemption) return fail(blocked('unknown_redemption', 'Diese Einlösung gibt es nicht.'))

  redemption.undoneAt = now.toISOString()

  if (redemption.unlockId === 's2_free_night_meal') {
    const day = (next.days[redemption.appDate] ??= {
      appDate: redemption.appDate,
      tasks: {},
      freeDay: false,
      nightMealLocked: false,
    })
    day.nightMealLocked = false
    if (redemption.revokedNightMeal) {
      day.tasks.night_meal_list = redemption.revokedNightMeal
      delete redemption.revokedNightMeal
    }
  }

  return succeed(next)
}

/** Alle Einlösungen, deren Fünf-Minuten-Fenster noch offen ist (§3.4). */
export function undoableRedemptions(state: AppState, now: Date): Redemption[] {
  return state.redemptions
    .filter((r) => !r.undoneAt && canUndo(state, r.id, now).allowed)
    .sort((a, b) => (a.redeemedAt < b.redeemedAt ? 1 : -1))
}

export function undoExpiresAt(redemption: Redemption): Date {
  return new Date(new Date(redemption.redeemedAt).getTime() + UNDO_WINDOW_MS)
}
