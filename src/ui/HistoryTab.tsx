// Verlauf (§4.3): Kalender und Gewicht. Der Kalender ist read-only – vergangene
// Tage lassen sich nirgends bearbeiten (§6.4). Einzige Ausnahme sind
// Gewichtseinträge, siehe removeWeight().

import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../app/store'
import { addDays, daysBetween, formatLong, parseAppDate, ymd } from '../domain/appDay'
import { UNLOCKS, taskLabel } from '../domain/rules'
import {
  creditedOn,
  expiredOn,
  getDay,
  isDayAchieved,
  isFreeDay,
  redemptionsOn,
  weeklyTrend,
  weightsSorted,
} from '../domain/selectors'
import {
  canRecordWeight,
  recordWeight,
  removeWeight,
  trendHint,
} from '../domain/weight'
import { ConfirmSheet, Icon, Segmented, Sheet, useToast } from './components'
import { StagnationSheet } from './StagnationSheet'
import { WeightProgress } from './WeightProgress'

type View = 'calendar' | 'weight'

export function HistoryTab({
  weighInPending,
  onWeighInConsumed,
}: {
  weighInPending?: boolean
  onWeighInConsumed?: () => void
}) {
  const [view, setView] = useState<View>('calendar')
  const [openEntry, setOpenEntry] = useState(false)

  // Der Wiegetag-Hinweis auf dem Heute-Tab landet direkt im Eingabefeld,
  // statt über Verlauf → Segment → Button → Sheet.
  useEffect(() => {
    if (!weighInPending) return
    setView('weight')
    setOpenEntry(true)
    onWeighInConsumed?.()
  }, [weighInPending, onWeighInConsumed])

  return (
    <>
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'calendar', label: 'Kalender' },
          { value: 'weight', label: 'Gewicht' },
        ]}
      />
      {view === 'calendar' ? (
        <CalendarView />
      ) : (
        <WeightView autoOpenEntry={openEntry} onEntryHandled={() => setOpenEntry(false)} />
      )}
    </>
  )
}

// ---------- Kalender ----------

const DOW = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const MONTH_FORMAT = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' })

function CalendarView() {
  const { state, appDate } = useStore()
  const [monthAnchor, setMonthAnchor] = useState(() => appDate.slice(0, 7))
  const [selected, setSelected] = useState<string | undefined>()

  const days = useMemo(() => {
    const first = parseAppDate(`${monthAnchor}-01`)
    const lead = (first.getDay() + 6) % 7 // Montag zuerst
    const start = addDays(ymd(first), -lead)
    return Array.from({ length: 42 }, (_, i) => addDays(start, i))
  }, [monthAnchor])

  const thisMonth = appDate.slice(0, 7)

  function shiftMonth(delta: number) {
    const anchor = parseAppDate(`${monthAnchor}-01`)
    const shifted = new Date(anchor.getFullYear(), anchor.getMonth() + delta, 1, 12)
    setMonthAnchor(ymd(shifted).slice(0, 7))
  }

  return (
    <>
      <div className="card">
        <div className="cal-nav">
          <button onClick={() => shiftMonth(-1)} aria-label="Vorheriger Monat">
            <Icon name="left" size={20} />
          </button>
          <span className="month">{MONTH_FORMAT.format(parseAppDate(`${monthAnchor}-01`))}</span>
          <button
            onClick={() => shiftMonth(1)}
            disabled={monthAnchor >= thisMonth}
            aria-label="Nächster Monat"
          >
            <Icon name="right" size={20} />
          </button>
        </div>

        <div className="calendar" style={{ marginTop: 12 }}>
          {DOW.map((label) => (
            <div key={label} className="dow">
              {label}
            </div>
          ))}
          {days.map((date) => {
            if (date.slice(0, 7) !== monthAnchor) return <div key={date} />

            const future = date > appDate
            const free = isFreeDay(state, date)
            const points = creditedOn(state, date)
            const unlocks = redemptionsOn(state, date).length
            // "Geschafft" ist die eigentliche Währung der App (§3.7) und
            // gehört deshalb sichtbar in den Kalender, nicht nur in die Flamme.
            const achieved = !free && isDayAchieved(state, date)

            return (
              <button
                key={date}
                className="cal-day"
                data-free={free}
                data-future={future}
                data-achieved={achieved}
                data-today={date === appDate}
                disabled={future}
                aria-label={describeDay(formatLong(date), { free, future, points, unlocks })}
                onClick={() => setSelected(date)}
              >
                <span className="num">{Number(date.slice(8))}</span>
                {!future && !free && points > 0 ? <span className="pts">{points}</span> : null}
                {unlocks > 0 ? <span className="dot" /> : null}
              </button>
            )
          })}
        </div>

        <div className="legend">
          <span>
            <i className="swatch achieved" /> geschafft
          </span>
          <span>
            <i className="swatch free" /> regelfrei
          </span>
          <span>
            <i className="swatch dot" /> Freischaltung
          </span>
        </div>
      </div>

      <DayDetail appDate={selected} onClose={() => setSelected(undefined)} />
    </>
  )
}

function describeDay(
  label: string,
  info: { free: boolean; future: boolean; points: number; unlocks: number },
): string {
  if (info.future) return `${label}, liegt in der Zukunft`
  if (info.free) return `${label}, regelfrei`

  const parts = [label, `${info.points} ${info.points === 1 ? 'Punkt' : 'Punkte'}`]
  if (info.unlocks > 0) {
    parts.push(`${info.unlocks} ${info.unlocks === 1 ? 'Freischaltung' : 'Freischaltungen'}`)
  }
  return parts.join(', ')
}

function DayDetail({ appDate, onClose }: { appDate: string | undefined; onClose: () => void }) {
  const { state } = useStore()
  if (!appDate) return null

  const day = getDay(state, appDate)
  const checked = Object.keys(day.tasks) as (keyof typeof day.tasks)[]
  const unlocks = redemptionsOn(state, appDate)
  const lost = expiredOn(state, appDate)
  const free = isFreeDay(state, appDate)

  return (
    <Sheet open onClose={onClose} title={formatLong(appDate)}>
      {free ? (
        <p>Regelfrei.</p>
      ) : checked.length === 0 && unlocks.length === 0 ? (
        <p>Nichts notiert.</p>
      ) : (
        <div className="stack tight">
          {checked.length > 0 ? (
            <>
              <span className="muted">Abgehakt</span>
              {checked.map((taskId) => (
                <div key={taskId}>
                  <Icon name="check" size={15} /> {taskLabel(taskId, state.settings.stepGoal)}
                  <span className="muted"> · +{day.tasks[taskId]?.pointsCredited}</span>
                </div>
              ))}
            </>
          ) : null}

          {unlocks.length > 0 ? (
            <>
              <span className="muted" style={{ marginTop: 8 }}>
                Eingelöst
              </span>
              {unlocks.map((redemption) => (
                <div key={redemption.id}>
                  {UNLOCKS[redemption.unlockId].name}
                  <span className="muted"> · −{redemption.cost}</span>
                </div>
              ))}
            </>
          ) : null}

          {lost > 0 ? (
            <span className="muted">
              {lost} {lost === 1 ? 'Punkt' : 'Punkte'} am Deckel verfallen
            </span>
          ) : null}
        </div>
      )}
      <button className="btn ghost" onClick={onClose}>
        Schließen
      </button>
    </Sheet>
  )
}

// ---------- Gewicht ----------

function WeightView({
  autoOpenEntry,
  onEntryHandled,
}: {
  autoOpenEntry?: boolean
  onEntryHandled?: () => void
}) {
  const { state, apply } = useStore()
  const toast = useToast()
  const [entryOpen, setEntryOpen] = useState(false)
  const [ladderOpen, setLadderOpen] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<string | undefined>()
  const [input, setInput] = useState('')

  useEffect(() => {
    if (!autoOpenEntry) return
    setEntryOpen(true)
    onEntryHandled?.()
  }, [autoOpenEntry, onEntryHandled])

  const trend = weeklyTrend(state)
  const hint = trendHint(state)
  const recent = weightsSorted(state).slice(-8).reverse()

  function save() {
    const kg = Number(input.replace(',', '.'))
    const gate = canRecordWeight(kg)
    if (!gate.allowed) {
      toast({ message: gate.reason })
      return
    }
    const result = apply((s, now) => recordWeight(s, kg, now))
    toast({ message: result.ok ? 'Eingetragen.' : result.reason })
    if (result.ok) {
      setInput('')
      setEntryOpen(false)
    }
  }

  return (
    <>
      {trend.length === 0 ? (
        <section className="card stack tight">
          <strong>Noch kein Gewicht eingetragen.</strong>
          <span className="muted">Einmal pro Woche reicht – gleicher Tag, morgens.</span>
        </section>
      ) : (
        <WeightProgress />
      )}

      {hint ? <div className="hint">{hint.text}</div> : null}

      {trend.length >= 2 ? (
        <section className="card">
          <WeightChart
            points={trend.slice(-26).map((entry) => ({ week: entry.weekStart, kg: entry.kg }))}
            target={state.settings.targetWeightKg}
          />
        </section>
      ) : null}

      <button className="btn primary" onClick={() => setEntryOpen(true)}>
        Gewicht eintragen
      </button>

      <button className="btn link" onClick={() => setLadderOpen(true)}>
        Was tun bei Stagnation?
      </button>

      {recent.length > 0 ? (
        <section className="card">
          <div className="section-title" style={{ marginTop: 0 }}>
            <span>Letzte Einträge</span>
          </div>
          <div className="stack tight">
            {recent.map((entry) => {
              const isTrend = trend.some((t) => t.appDate === entry.appDate)
              return (
                <div key={entry.appDate} className="entry-row">
                  <span className={isTrend ? undefined : 'muted'}>{formatLong(entry.appDate)}</span>
                  <span className={isTrend ? undefined : 'muted'}>
                    {entry.kg.toFixed(1).replace('.', ',')} kg
                  </span>
                  <button
                    className="chip subtle"
                    aria-label={`Eintrag vom ${formatLong(entry.appDate)} löschen`}
                    onClick={() => setPendingDelete(entry.appDate)}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              )
            })}
          </div>
          <div className="muted" style={{ marginTop: 8 }}>
            Grau: zweiter Eintrag derselben Woche, zählt nicht für den Trend.
          </div>
        </section>
      ) : null}

      <Sheet open={entryOpen} onClose={() => setEntryOpen(false)} title="Gewicht eintragen">
        <div className="field">
          <label htmlFor="kg">Kilogramm</label>
          <input
            id="kg"
            type="text"
            inputMode="decimal"
            placeholder="107,4"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') save()
            }}
          />
        </div>
        <button className="btn primary" onClick={save}>
          Speichern
        </button>
      </Sheet>

      <ConfirmSheet
        open={pendingDelete !== undefined}
        title="Eintrag löschen?"
        body="Für vertippte Messwerte – der Trend rechnet danach ohne diesen Wert."
        confirmLabel="Löschen"
        danger
        onConfirm={() => {
          if (pendingDelete) {
            const result = apply((s) => removeWeight(s, pendingDelete))
            toast({ message: result.ok ? 'Gelöscht.' : result.reason })
          }
          setPendingDelete(undefined)
        }}
        onCancel={() => setPendingDelete(undefined)}
      />

      <StagnationSheet open={ladderOpen} onClose={() => setLadderOpen(false)} />
    </>
  )
}

interface ChartPoint {
  week: string
  kg: number
}

/**
 * Handgezeichnetes SVG statt Chart-Bibliothek: klein, offline, themefähig.
 * Die x-Achse ist zeitproportional – bei äquidistanten Punkten würden
 * Wiegelücken optisch verschwinden und der Verlauf steiler wirken, als er ist.
 */
function WeightChart({ points, target }: { points: ChartPoint[]; target: number }) {
  const W = 320
  const H = 150
  const PAD = { top: 10, right: 10, bottom: 18, left: 34 }

  const first = points[0]
  const last = points[points.length - 1]
  if (!first || !last) return null

  const values = [...points.map((p) => p.kg), target]
  const min = Math.floor(Math.min(...values) - 1)
  const max = Math.ceil(Math.max(...values) + 1)
  const span = Math.max(1, max - min)
  const totalDays = Math.max(1, daysBetween(first.week, last.week))

  const x = (week: string) =>
    PAD.left + (daysBetween(first.week, week) / totalDays) * (W - PAD.left - PAD.right)
  const y = (value: number) => PAD.top + ((max - value) * (H - PAD.top - PAD.bottom)) / span

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.week)},${y(p.kg)}`).join(' ')
  const targetY = y(target)

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Gewichtsverlauf">
      <line
        x1={PAD.left}
        x2={W - PAD.right}
        y1={targetY}
        y2={targetY}
        stroke="var(--green)"
        strokeWidth="1"
        strokeDasharray="4 4"
        opacity="0.8"
      />
      <text x={2} y={targetY + 4} fontSize="9" fill="var(--green)">
        {target.toFixed(0)}
      </text>
      <text x={2} y={y(max) + 4} fontSize="9" fill="var(--faint)">
        {max}
      </text>
      <text x={2} y={y(min) + 4} fontSize="9" fill="var(--faint)">
        {min}
      </text>

      <path d={path} fill="none" stroke="var(--text)" strokeWidth="2" strokeLinejoin="round" />
      {points.map((p) => (
        <circle key={p.week} cx={x(p.week)} cy={y(p.kg)} r="2.5" fill="var(--text)" />
      ))}

      <text x={PAD.left} y={H - 4} fontSize="9" fill="var(--faint)">
        {first.week.slice(8)}.{first.week.slice(5, 7)}.
      </text>
      <text x={W - PAD.right} y={H - 4} fontSize="9" fill="var(--faint)" textAnchor="end">
        {last.week.slice(8)}.{last.week.slice(5, 7)}.
      </text>
    </svg>
  )
}
