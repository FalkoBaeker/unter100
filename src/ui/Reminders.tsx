// Erinnerungen (§8, angepasst). Geplante lokale Notifications gibt es im Web
// ohne Push-Server nicht – auf iOS gar nicht. Statt eines Schalters, der nichts
// tut, erinnert die App beim Öffnen.

import { useEffect, useState } from 'react'
import { useStore } from '../app/store'
import { DAY_START_HOUR, TASK_ORDER } from '../domain/rules'
import { weekStartOf, weekdayOf } from '../domain/appDay'
import { getDay, isFreeDay } from '../domain/selectors'
import { dismissHint, isHintDismissed, minutesOfDay } from '../domain/settings'

const BACKUP_REMINDER_DAYS = 30
/** Im Browser-Tab räumt iOS den Speicher nach sieben Tagen Nichtnutzung. */
const BACKUP_REMINDER_DAYS_UNINSTALLED = 7

function isInstalled(): boolean {
  if (typeof window === 'undefined') return true
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches
  const iosStandalone = (window.navigator as { standalone?: boolean }).standalone === true
  return Boolean(standalone || iosStandalone)
}

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
}

interface Hint {
  id: string
  text: string
  action?: { label: string; run: () => void }
}

export function Reminders({ onWeighIn }: { onWeighIn: () => void }) {
  const { state, now, appDate, apply } = useStore()
  const [installed, setInstalled] = useState(true)

  useEffect(() => setInstalled(isInstalled()), [])

  const { settings } = state
  const hints: Hint[] = []

  if (settings.remindersEnabled && !isFreeDay(state, appDate)) {
    const minutes = now.getHours() * 60 + now.getMinutes()
    const eveningStart = minutesOfDay(settings.reminderEveningTime) ?? 21 * 60 + 30
    const morningStart = minutesOfDay(settings.reminderMorningTime) ?? 8 * 60

    // Das Abendfenster reicht über Mitternacht bis zum Ende des App-Tags.
    const inEvening = minutes >= eveningStart || minutes < DAY_START_HOUR * 60
    const nothingChecked = TASK_ORDER.every((id) => !getDay(state, appDate).tasks[id])

    if (inEvening && nothingChecked) {
      hints.push({
        id: 'evening',
        text: 'Tages-Check: Schritte, Anker, Nachtliste – was war heute?',
      })
    }

    const weighedThisWeek = state.weights.some((entry) => entry.weekStart === weekStartOf(appDate))
    const afterMorning = minutes >= morningStart && minutes >= DAY_START_HOUR * 60

    if (weekdayOf(appDate) === settings.weighDay && afterMorning && !weighedThisWeek) {
      hints.push({
        id: 'weigh',
        text: 'Wiegetag. Einmal druff, einmal eintragen.',
        action: { label: 'Eintragen', run: onWeighIn },
      })
    }
  }

  const lastBackup = settings.lastBackupAt ? new Date(settings.lastBackupAt) : undefined
  const daysSinceBackup = lastBackup
    ? Math.floor((now.getTime() - lastBackup.getTime()) / 86_400_000)
    : Number.POSITIVE_INFINITY
  const hasData = Object.keys(state.days).length > 0 || state.weights.length > 0
  const backupDue = installed ? BACKUP_REMINDER_DAYS : BACKUP_REMINDER_DAYS_UNINSTALLED

  if (hasData && daysSinceBackup >= backupDue) {
    hints.push({
      id: 'backup',
      text: 'Backup empfohlen – Einstellungen → Exportieren. Alle Daten liegen nur auf diesem Gerät.',
    })
  }

  // Der wichtigste Hinweis der App: als Browser-Tab löscht iOS den Speicher
  // nach sieben Tagen ohne Nutzung, und `storage.persist()` hilft dort nicht.
  if (!installed && hasData) {
    hints.push({
      id: 'install',
      text: isIos()
        ? 'Läuft im Browser-Tab. Safari löscht die Daten nach sieben Tagen ohne Nutzung – über Teilen → „Zum Home-Bildschirm" installieren.'
        : 'Läuft im Browser-Tab. Auf dem Home-Bildschirm sind die Daten sicherer vor dem Aufräumen des Browsers.',
    })
  }

  const visible = hints.filter((hint) => !isHintDismissed(state, hint.id, appDate))
  if (visible.length === 0) return null

  return (
    <>
      {visible.map((hint) => (
        <section key={hint.id} className="card flat hint-card">
          <span className="text">{hint.text}</span>
          <span className="actions">
            {hint.action ? (
              <button className="chip" onClick={hint.action.run}>
                {hint.action.label}
              </button>
            ) : null}
            <button
              className="chip subtle"
              onClick={() => apply((s, at) => dismissHint(s, hint.id, at))}
            >
              ok
            </button>
          </span>
        </section>
      ))}
    </>
  )
}
