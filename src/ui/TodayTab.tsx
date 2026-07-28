// Startscreen (§4.1). Die wichtigen Aktionen liegen unten – die App wird
// einhändig mit dem Daumen bedient (§2).

import { useState } from 'react'
import { useStore } from '../app/store'
import { canMarkFreeDay, clearFreeDay, markFreeDay } from '../domain/freeDay'
import { canCheckTask, toggleTask } from '../domain/ledger'
import { canRedeem, canUndo, undoRedemption } from '../domain/redeem'
import {
  FREE_PASS,
  MAX_DAILY_POINTS,
  NIGHT_MEAL_LIST,
  POINT_CAP,
  TASK_ORDER,
  TASK_POINTS,
  UNLOCKS,
  UNLOCKS_BY_TIER,
  WORKOUTS_PER_WEEK_TARGET,
  taskLabel,
} from '../domain/rules'
import {
  balance,
  creditedOn,
  expiredOn,
  getDay,
  isFreeDay,
  isVacation,
  redemptionsOn,
  tierCountOn,
  workoutsInWeekOf,
} from '../domain/selectors'
import type { IconName } from './components'
import type { TaskId } from '../domain/types'
import { ConfirmSheet, Icon, Sheet, useToast } from './components'
import { WeightProgress } from './WeightProgress'
import { useRedeemAction } from './useRedeemAction'

const TASK_ICONS: Record<TaskId, IconName> = {
  steps_6k: 'steps',
  steps_10k: 'steps',
  anchor_meal: 'meal',
  night_meal_list: 'moon',
  workout: 'dumbbell',
}

export function TodayTab() {
  const { state, now, appDate, apply } = useStore()
  const toast = useToast()
  const redeemNow = useRedeemAction()

  const [pickerOpen, setPickerOpen] = useState(false)
  const [freeDayOpen, setFreeDayOpen] = useState(false)

  const day = getDay(state, appDate)
  const points = balance(state)
  const earnedToday = creditedOn(state, appDate)
  const lostToday = expiredOn(state, appDate)
  const workouts = workoutsInWeekOf(state, appDate)
  const freeToday = isFreeDay(state, appDate)
  const onVacation = isVacation(state.settings, appDate)
  const todaysUnlocks = redemptionsOn(state, appDate)

  function onToggle(taskId: TaskId) {
    const result = apply((s, at) => toggleTask(s, taskId, at))
    if (!result.ok) toast({ message: result.reason })
  }

  if (freeToday) {
    return (
      <>
        <div className="card">
          <div className="stack tight">
            <strong>Heute ist regelfrei.</strong>
            <span className="muted">
              {onVacation
                ? 'Urlaubsmodus läuft. Keine Aufgaben, keine Punkte – morgen geht es weiter.'
                : 'Keine Aufgaben, keine Punkte. Die Streak bleibt, wo sie ist.'}
            </span>
          </div>
        </div>

        {!onVacation ? (
          <button className="btn link" onClick={() => setFreeDayOpen(true)}>
            Doch nicht regelfrei
          </button>
        ) : null}

        <ConfirmSheet
          open={freeDayOpen}
          title="Regelfrei zurücknehmen?"
          body="Der Tag zählt dann wieder normal, Aufgaben lassen sich wieder abhaken."
          confirmLabel="Zurücknehmen"
          onConfirm={() => {
            const result = apply((s, at) => clearFreeDay(s, at))
            if (!result.ok) toast({ message: result.reason })
            setFreeDayOpen(false)
          }}
          onCancel={() => setFreeDayOpen(false)}
        />
      </>
    )
  }

  const tier1UsedToday = tierCountOn(state, appDate, 1) > 0
  const quickAvailable = !tier1UsedToday && points >= 2

  return (
    <>
      <section className="card">
        <div className="balance">
          <span className="value">{points}</span>
          <span className="unit">{points === 1 ? 'Punkt' : 'Punkte'}</span>
        </div>
        <div className="balance-meta">
          Heute verdient: {earnedToday} von {MAX_DAILY_POINTS} · Deckel {POINT_CAP}
          {lostToday > 0 ? ` · ${lostToday} verfallen` : ''}
        </div>
        {points >= POINT_CAP ? (
          <div className="hint">Konto voll – Zeit zu genießen.</div>
        ) : points >= POINT_CAP - 4 ? (
          <div className="hint">Konto fast voll. Zeit, was einzulösen?</div>
        ) : null}
      </section>

      <WeightProgress compact />

      <div className="section-title">
        <span>Heute</span>
        <span className="count">
          Training {workouts.done}/{WORKOUTS_PER_WEEK_TARGET} diese Woche
        </span>
      </div>

      <div className="stack tight">
        {TASK_ORDER.map((taskId) => {
          const entry = day.tasks[taskId]
          const gate = canCheckTask(state, taskId, now)
          const locked = !entry && !gate.allowed && gate.code === 'night_meal_locked'

          return (
            <button
              key={taskId}
              className="task"
              data-checked={Boolean(entry)}
              data-locked={locked}
              disabled={locked}
              onClick={() => onToggle(taskId)}
            >
              <span className="box">{entry ? <Icon name="check" size={17} /> : null}</span>
              <span className="glyph">
                <Icon name={TASK_ICONS[taskId]} size={19} />
              </span>
              <span className="label">
                <span className="name">{taskLabel(taskId, state.settings.stepGoal)}</span>
                {locked ? (
                  <span className="note">Entfällt heute – freie Nachtmahlzeit eingelöst.</span>
                ) : taskId === 'steps_10k' ? (
                  <span className="note">Bonus, zusätzlich zur Basis</span>
                ) : null}
              </span>
              {entry && entry.pointsExpired > 0 ? (
                <span className="pts expired">+{TASK_POINTS[taskId]}</span>
              ) : (
                <span className="pts">+{TASK_POINTS[taskId]}</span>
              )}
            </button>
          )
        })}
      </div>

      {todaysUnlocks.length > 0 ? (
        <section className="card flat">
          <div className="stack tight">
            <span className="muted">Heute Abend freigeschaltet</span>
            {todaysUnlocks.map((redemption) => {
              // Jede Einlösung bekommt ihr eigenes Rückgängig, solange ihr
              // Fünf-Minuten-Fenster offen ist – nicht nur die jüngste.
              const undoable = canUndo(state, redemption.id, now).allowed

              return (
                <div key={redemption.id} className="entry-row">
                  <span>
                    <Icon name="check" size={15} /> {UNLOCKS[redemption.unlockId].name}
                  </span>
                  <span className="muted">−{redemption.cost}</span>
                  {undoable ? (
                    <button
                      className="chip subtle"
                      onClick={() => {
                        const result = apply((s, at) => undoRedemption(s, redemption.id, at))
                        toast({ message: result.ok ? 'Zurückgenommen.' : result.reason })
                      }}
                    >
                      Rückgängig
                    </button>
                  ) : null}
                </div>
              )
            })}
          </div>
        </section>
      ) : null}

      {quickAvailable ? (
        <button className="btn amber" onClick={() => setPickerOpen(true)}>
          Kleine Freischaltung einlösen (2 P)
        </button>
      ) : null}

      <details className="card collapsible">
        <summary>Nachtmahlzeit – die Liste</summary>
        <ul>
          {NIGHT_MEAL_LIST.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </details>

      <details className="card collapsible">
        <summary>Freifahrschein</summary>
        <ul>
          {FREE_PASS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </details>

      <button
        className="btn link"
        onClick={() => {
          const gate = canMarkFreeDay(state, now)
          if (!gate.allowed) {
            toast({ message: gate.reason })
            return
          }
          setFreeDayOpen(true)
        }}
      >
        Heute regelfrei machen
      </button>

      <Sheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Kleine Freischaltung – 2 Punkte"
      >
        <div className="stack tight">
          {UNLOCKS_BY_TIER[1].map((unlock) => {
            const gate = canRedeem(state, unlock.id, now)
            return (
              <button
                key={unlock.id}
                className="unlock"
                data-locked={!gate.allowed}
                disabled={!gate.allowed}
                onClick={() => {
                  redeemNow(unlock.id)
                  setPickerOpen(false)
                }}
              >
                <span className="body">
                  <span className="name">{unlock.name}</span>
                  {unlock.note ? <span className="note">{unlock.note}</span> : null}
                  {!gate.allowed ? <span className="why">{gate.reason}</span> : null}
                </span>
              </button>
            )
          })}
        </div>
      </Sheet>

      <ConfirmSheet
        open={freeDayOpen}
        title="Heute regelfrei machen?"
        body={
          <div className="stack tight">
            <p>Keine Aufgaben, keine Punkte, keine Einlösungen. Die Streak bleibt erhalten.</p>
            <p>Einer pro Woche ist im System eingepreist. Für Urlaub gibt es den Urlaubsmodus.</p>
          </div>
        }
        confirmLabel="Regelfrei machen"
        onConfirm={() => {
          const result = apply((s, at) => markFreeDay(s, at))
          if (!result.ok) toast({ message: result.reason })
          setFreeDayOpen(false)
        }}
        onCancel={() => setFreeDayOpen(false)}
      />
    </>
  )
}
