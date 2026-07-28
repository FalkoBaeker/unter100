// Auffangnetz für Renderfehler. Ohne das gäbe es einen weißen Bildschirm und
// der Nutzer wüsste nicht, ob seine Daten noch da sind.

import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { backupFilename, serializeBackup } from '../backup/backup'
import { db } from '../db/database'
import { loadState } from '../db/repository'

interface State {
  error?: Error
  exported?: 'ok' | 'failed'
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = {}

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Renderfehler', error, info.componentStack)
  }

  /**
   * Liest bewusst direkt aus IndexedDB statt aus dem React-Zustand: wenn der
   * Baum abgestürzt ist, ist die Datenbank die verlässlichere Quelle.
   */
  private exportBackup = async () => {
    try {
      const state = await loadState(db())
      const now = new Date()
      const blob = new Blob([serializeBackup(state, now)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = backupFilename(now)
      link.click()
      URL.revokeObjectURL(url)
      this.setState({ exported: 'ok' })
    } catch (error) {
      console.error('Notfall-Export fehlgeschlagen', error)
      this.setState({ exported: 'failed' })
    }
  }

  render() {
    const { error, exported } = this.state
    if (!error) return this.props.children

    return (
      <div className="shell">
        <div className="scroll" style={{ justifyContent: 'center' }}>
          <section className="card stack">
            <strong>Da ist etwas schiefgelaufen.</strong>
            <span className="muted">
              Deine Daten liegen weiterhin auf dem Gerät – der Fehler steckt in der Anzeige, nicht
              im Speicher. Sicherheitshalber trotzdem erst ein Backup ziehen.
            </span>
            {exported === 'ok' ? <span className="muted">Backup gespeichert.</span> : null}
            {exported === 'failed' ? (
              <span style={{ color: 'var(--amber)' }}>Export fehlgeschlagen.</span>
            ) : null}
          </section>

          <button className="btn primary" onClick={() => void this.exportBackup()}>
            Backup exportieren
          </button>
          <button className="btn ghost" onClick={() => window.location.reload()}>
            Neu laden
          </button>

          <details className="card collapsible">
            <summary>Technische Details</summary>
            <pre style={{ whiteSpace: 'pre-wrap', fontSize: '0.75rem', color: 'var(--muted)' }}>
              {error.message}
            </pre>
          </details>
        </div>
      </div>
    )
  }
}
