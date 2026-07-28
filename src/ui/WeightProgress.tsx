// Start → aktuell → Ziel. Für eine Abnehm-App die zentrale Motivationsanzeige:
// die App trackt sonst penibel den Tag, zeigt aber nie den Gesamterfolg.

import { useStore } from '../app/store'
import { goalProgress } from '../domain/weight'
import { ProgressBar } from './components'

function kg(value: number): string {
  return `${value.toFixed(1).replace('.', ',')} kg`
}

export function WeightProgress({ compact }: { compact?: boolean }) {
  const { state } = useStore()
  const progress = goalProgress(state)
  if (!progress) return null

  const remaining = Math.max(0, progress.currentKg - progress.targetKg)
  const reached = remaining <= 0

  if (compact) {
    return (
      <section className="card flat">
        <div className="progress-line">
          <span>
            <strong>{kg(progress.lostKg)}</strong> geschafft
          </span>
          <span className="muted">{reached ? 'Ziel erreicht' : `noch ${kg(remaining)}`}</span>
        </div>
        <ProgressBar fraction={progress.fraction} />
      </section>
    )
  }

  return (
    <section className="card">
      <div className="balance">
        <span className="value" style={{ color: 'var(--text)' }}>
          {progress.currentKg.toFixed(1).replace('.', ',')}
        </span>
        <span className="unit">kg</span>
      </div>

      <div className="balance-meta">
        {reached
          ? 'Ziel erreicht. Respekt.'
          : `Noch ${kg(remaining)} bis ${kg(progress.targetKg)}`}
      </div>

      <div style={{ marginTop: 14 }}>
        <ProgressBar fraction={progress.fraction} />
        <div className="progress-scale">
          <span>{kg(progress.startKg)}</span>
          <span className="won">
            {progress.lostKg >= 0 ? `${kg(progress.lostKg)} geschafft` : `${kg(-progress.lostKg)} drüber`}
          </span>
          <span>{kg(progress.targetKg)}</span>
        </div>
      </div>
    </section>
  )
}
