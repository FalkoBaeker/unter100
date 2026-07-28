// Stagnations-Assistent (§3.8). Reiner Info-Screen: die App ändert von sich aus
// nichts, sie zeigt nur die Leiter aus Teil 4 des Regelwerks.

import { useStore } from '../app/store'
import { STEP_BONUS_OFFSET } from '../domain/rules'
import { setStepGoal } from '../domain/settings'
import type { StepGoal } from '../domain/types'
import { Sheet, useToast } from './components'

const STEP_GOALS: StepGoal[] = [6000, 8000, 10000]

const LADDER = [
  {
    title: 'Erst: Schritte auf 8.000 erhöhen',
    body: 'Zwei Wochen laufen lassen. Wenn sich etwas tut, hier aufhören.',
  },
  {
    title: 'Dann: kleine Freischaltung auf 4–5 Tage begrenzen',
    body: 'Nicht abschaffen – nur nicht mehr jeden Abend.',
  },
  {
    title: 'Zuletzt: das Beilagen-Viertel verkleinern',
    body: 'Regel 1, das Viertel mit Kartoffeln, Reis oder Nudeln.',
  },
]

export function StagnationSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, apply } = useStore()
  const toast = useToast()

  function changeStepGoal(goal: StepGoal) {
    const result = apply((s) => setStepGoal(s, goal))
    toast({
      message: result.ok
        ? `Schrittziel steht jetzt auf ${goal.toLocaleString('de-DE')}.`
        : result.reason,
    })
  }

  return (
    <Sheet open={open} onClose={onClose} title="Wenn sich nichts tut">
      <p>
        Drei Wochen Stillstand trotz Regeltreue? Dann in dieser Reihenfolge – und immer nur eine
        Änderung auf einmal.
      </p>

      <ol className="stack tight" style={{ margin: 0, paddingLeft: 20 }}>
        {LADDER.map((step) => (
          <li key={step.title} style={{ marginBottom: 10 }}>
            <strong>{step.title}</strong>
            <div className="muted">{step.body}</div>
          </li>
        ))}
      </ol>

      <div className="field">
        <label htmlFor="stepgoal">Schrittziel</label>
        <select
          id="stepgoal"
          value={state.settings.stepGoal}
          onChange={(event) => changeStepGoal(Number(event.target.value) as StepGoal)}
        >
          {STEP_GOALS.map((goal) => (
            <option key={goal} value={goal}>
              {goal.toLocaleString('de-DE')} · Bonus ab{' '}
              {(goal + STEP_BONUS_OFFSET).toLocaleString('de-DE')}
            </option>
          ))}
        </select>
      </div>
      <p>Die Punktwerte bleiben gleich – nur die Schwelle verschiebt sich.</p>

      <button className="btn ghost" onClick={onClose}>
        Schließen
      </button>
    </Sheet>
  )
}
