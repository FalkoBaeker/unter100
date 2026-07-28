// Freischaltungen (§4.2). Gesperrte Karten nennen immer den konkreten Grund –
// nie nur ein ausgegrautes Nichts.

import { useState } from 'react'
import { useStore } from '../app/store'
import { canRedeem, effectiveCost } from '../domain/redeem'
import { TIER2_PER_WEEK, TIER3_PER_WEEK, UNLOCKS, UNLOCKS_BY_TIER } from '../domain/rules'
import { balance, isFreeDay, tierCountInWeekOf, tierCountOn } from '../domain/selectors'
import type { Tier, UnlockId } from '../domain/types'
import { ConfirmSheet, ProgressBar } from './components'
import { useRedeemAction } from './useRedeemAction'

// Das Limit steht rechts als Zähler – die Überschrift bleibt kurz, damit sie
// auf 375 px nicht umbricht.
const SECTIONS: { tier: Tier; title: string }[] = [
  { tier: 1, title: 'Klein · 2 Punkte' },
  { tier: 2, title: 'Mittel · 5 Punkte' },
  { tier: 3, title: 'Groß · Sparziel' },
]

export function UnlocksTab() {
  const { state, now, appDate } = useStore()
  const redeemNow = useRedeemAction()
  const [pending, setPending] = useState<UnlockId | undefined>()

  const points = balance(state)
  const freeToday = isFreeDay(state, appDate)

  function usageLabel(tier: Tier): string {
    if (tier === 1) {
      return tierCountOn(state, appDate, 1) > 0 ? 'heute genutzt' : 'heute noch frei'
    }
    const used = tierCountInWeekOf(state, appDate, tier)
    const limit = tier === 2 ? TIER2_PER_WEEK : TIER3_PER_WEEK
    return `${used} von ${limit} diese Woche`
  }

  return (
    <>
      <section className="card">
        <div className="balance">
          <span className="value">{points}</span>
          <span className="unit">{points === 1 ? 'Punkt' : 'Punkte'} auf dem Konto</span>
        </div>
        {freeToday ? (
          <div className="hint calm">Heute ist regelfrei – Einlösungen pausieren.</div>
        ) : null}
      </section>

      {SECTIONS.map((section) => (
        <div key={section.tier}>
          <div className="section-title">
            <span>{section.title}</span>
            <span className="count">{usageLabel(section.tier)}</span>
          </div>

          <div className="stack tight">
            {UNLOCKS_BY_TIER[section.tier].map((unlock) => {
              const gate = canRedeem(state, unlock.id, now)
              const cost = effectiveCost(state, unlock.id, now)

              // Beim Sparziel ist der Weg dahin die eigentliche Information –
              // genau dafür gibt es den 40er-Deckel.
              const saving = section.tier === 3 && points < cost

              return (
                <div key={unlock.id} className="unlock" data-locked={!gate.allowed}>
                  <div className="body">
                    <div className="name">{unlock.name}</div>
                    {unlock.note ? <div className="note">{unlock.note}</div> : null}
                    {saving ? (
                      <div className="saving">
                        <ProgressBar fraction={points / cost} tone="amber" />
                        <span className="note">
                          {points}/{cost} gespart
                        </span>
                      </div>
                    ) : !gate.allowed ? (
                      <div className="why">{gate.reason}</div>
                    ) : null}
                  </div>
                  <button
                    className="action"
                    disabled={!gate.allowed}
                    onClick={() => setPending(unlock.id)}
                  >
                    {cost} P
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      ))}

      <ConfirmSheet
        open={pending !== undefined}
        title={
          pending
            ? `${effectiveCost(state, pending, now)} Punkte einlösen für: ${UNLOCKS[pending].name}?`
            : ''
        }
        body={
          pending === 's2_free_night_meal'
            ? 'Der Punkt für die Nachtmahlzeit von der Liste entfällt heute. Ein gesetzter Haken wird entfernt.'
            : 'Einlösen ist endgültig. Fünf Minuten lang lässt es sich noch rückgängig machen.'
        }
        confirmLabel="Einlösen"
        onConfirm={() => {
          if (pending) redeemNow(pending)
          setPending(undefined)
        }}
        onCancel={() => setPending(undefined)}
      />
    </>
  )
}
