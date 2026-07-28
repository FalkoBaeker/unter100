// Onboarding (§4.5). Drei Schritte, danach direkt in den Heute-Tab.

import { useState } from 'react'
import { useStore } from '../app/store'
import { STEP_BONUS_OFFSET } from '../domain/rules'
import { canCompleteOnboarding, completeOnboarding } from '../domain/settings'
import type { StepGoal, Weekday } from '../domain/types'

const WEEKDAYS: { value: Weekday; label: string }[] = [
  { value: 1, label: 'Montag' },
  { value: 2, label: 'Dienstag' },
  { value: 3, label: 'Mittwoch' },
  { value: 4, label: 'Donnerstag' },
  { value: 5, label: 'Freitag' },
  { value: 6, label: 'Samstag' },
  { value: 0, label: 'Sonntag' },
]

const STEP_GOALS: StepGoal[] = [6000, 8000, 10000]

export function Onboarding() {
  const { apply } = useStore()
  const [step, setStep] = useState(0)
  const [start, setStart] = useState('110,0')
  const [target, setTarget] = useState('99,9')
  const [weighDay, setWeighDay] = useState<Weekday>(1)
  const [stepGoal, setStepGoal] = useState<StepGoal>(6000)
  const [error, setError] = useState<string | undefined>()

  // Ungültige Eingaben still durch den Default zu ersetzen wäre das Schlimmste:
  // der Nutzer tippt sich vertippt und merkt nie, dass etwas anderes drinsteht.
  const input = {
    startWeightKg: Number(start.replace(',', '.')),
    targetWeightKg: Number(target.replace(',', '.')),
    weighDay,
    stepGoal,
  }
  const gate = canCompleteOnboarding(input)

  function finish() {
    const result = apply((s) => completeOnboarding(s, input))
    if (!result.ok) setError(result.reason)
  }

  return (
    <div className="shell">
      <div className="scroll" style={{ paddingBottom: 24, justifyContent: 'center' }}>
        <div className="center" style={{ marginBottom: 8 }}>
          <h1 style={{ margin: 0, fontSize: '1.7rem', letterSpacing: '-0.02em' }}>Unter 100</h1>
          <span className="muted">Schritt {step + 1} von 3</span>
        </div>

        {step === 0 ? (
          <section className="card stack">
            <strong>Wo stehst du, wo willst du hin?</strong>
            <div className="field">
              <label htmlFor="start">Startgewicht (kg)</label>
              <input
                id="start"
                type="text"
                inputMode="decimal"
                value={start}
                onChange={(event) => setStart(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="target">Zielgewicht (kg)</label>
              <input
                id="target"
                type="text"
                inputMode="decimal"
                value={target}
                onChange={(event) => setTarget(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="weighday">Wiegetag</label>
              <select
                id="weighday"
                value={weighDay}
                onChange={(event) => setWeighDay(Number(event.target.value) as Weekday)}
              >
                {WEEKDAYS.map((day) => (
                  <option key={day.value} value={day.value}>
                    {day.label}
                  </option>
                ))}
              </select>
            </div>
            <span className="muted">Einmal pro Woche, morgens, gleiche Uhrzeit (Regel 12).</span>
            {!gate.allowed ? (
              <span style={{ color: 'var(--amber)' }}>{gate.reason}</span>
            ) : null}
          </section>
        ) : null}

        {step === 1 ? (
          <section className="card stack">
            <strong>Dein Schrittziel</strong>
            <div className="field">
              <label htmlFor="goal">Schritte pro Tag</label>
              <select
                id="goal"
                value={stepGoal}
                onChange={(event) => setStepGoal(Number(event.target.value) as StepGoal)}
              >
                {STEP_GOALS.map((goal) => (
                  <option key={goal} value={goal}>
                    {goal.toLocaleString('de-DE')} · Bonus ab{' '}
                    {(goal + STEP_BONUS_OFFSET).toLocaleString('de-DE')}
                  </option>
                ))}
              </select>
            </div>
            <span className="muted">
              6.000 ist der Startwert aus Regel 9. Höher gehen kannst du später jederzeit über den
              Stagnations-Assistenten.
            </span>
          </section>
        ) : null}

        {step === 2 ? (
          <section className="card stack">
            <strong>Alle Daten bleiben auf diesem Gerät.</strong>
            <span className="muted">
              Kein Server, kein Konto, kein Sync. Das heißt aber auch: Wenn du den Browser-Speicher
              löschst oder das Handy wechselst, sind die Daten weg.
            </span>
            <span className="muted">
              Mach ab und zu ein Backup über Einstellungen → Export. Die App erinnert dich alle 30
              Tage daran.
            </span>
            <span className="muted">
              Erinnerungen laufen in der App selbst – Web-Apps können keine Benachrichtigungen
              planen, wenn sie geschlossen sind.
            </span>
          </section>
        ) : null}

        {error ? <span style={{ color: 'var(--amber)' }}>{error}</span> : null}

        <div className="row">
          {step > 0 ? (
            <button className="btn ghost" onClick={() => setStep((s) => s - 1)}>
              Zurück
            </button>
          ) : null}
          <button
            className="btn primary"
            disabled={step === 0 && !gate.allowed}
            onClick={() => (step === 2 ? finish() : setStep((s) => s + 1))}
          >
            {step === 2 ? 'Los geht’s' : 'Weiter'}
          </button>
        </div>
      </div>
    </div>
  )
}
