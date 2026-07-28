// Einstellungen (§4.6) inklusive Export/Import (§9). Jede Änderung läuft über
// die Domäne – die Validierung gehört dorthin, nicht in dieses Formular.

import { useRef, useState } from 'react'
import { useStore } from '../app/store'
import { backupFilename, parseBackupJson, serializeBackup } from '../backup/backup'
import { toAppDate } from '../domain/appDay'
import { canSetVacation, clearVacation, setVacation } from '../domain/freeDay'
import { STEP_BONUS_OFFSET } from '../domain/rules'
import {
  markBackupDone,
  setReminderTimes,
  setRemindersEnabled,
  setStepGoal,
  setTargetWeight,
  setWeighDay,
} from '../domain/settings'
import type { StepGoal, Weekday } from '../domain/types'
import { ConfirmSheet, Sheet, useToast } from './components'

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

export function SettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, apply, applyState, replaceAll, wipe } = useStore()
  const toast = useToast()
  const fileInput = useRef<HTMLInputElement>(null)

  const [confirmWipe, setConfirmWipe] = useState(false)
  const [pendingImport, setPendingImport] = useState<string | undefined>()
  const [vacationFrom, setVacationFrom] = useState(state.settings.vacationFrom ?? '')
  const [vacationTo, setVacationTo] = useState(state.settings.vacationTo ?? '')

  const settings = state.settings

  function report(result: { ok: boolean; reason?: string }, success: string) {
    toast({ message: result.ok ? success : (result.reason ?? 'Ging nicht.') })
  }

  function exportBackup() {
    const now = new Date()
    const blob = new Blob([serializeBackup(state, now)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = backupFilename(now)
    link.click()
    URL.revokeObjectURL(url)
    applyState((s, at) => markBackupDone(s, at))
    toast({ message: 'Backup gespeichert.' })
  }

  function applyImport(text: string) {
    const parsed = parseBackupJson(text)
    if (!parsed.ok) {
      toast({ message: parsed.reason })
      return
    }
    replaceAll(parsed.value)
    toast({ message: 'Backup eingespielt.' })
    onClose()
  }

  function applyVacation() {
    if (!vacationFrom || !vacationTo) {
      toast({ message: 'Bitte Start und Ende wählen.' })
      return
    }
    report(apply((s, now) => setVacation(s, vacationFrom, vacationTo, now)), 'Urlaubsmodus gesetzt.')
  }

  const vacationGate =
    vacationFrom && vacationTo ? canSetVacation(vacationFrom, vacationTo, new Date()) : undefined

  return (
    <>
      <Sheet open={open} onClose={onClose} title="Einstellungen">
        <div className="field">
          <label htmlFor="set-target">Zielgewicht (kg)</label>
          <input
            id="set-target"
            type="text"
            inputMode="decimal"
            defaultValue={settings.targetWeightKg.toFixed(1).replace('.', ',')}
            onBlur={(event) => {
              const value = Number(event.target.value.replace(',', '.'))
              if (value === settings.targetWeightKg) return
              const result = apply((s) => setTargetWeight(s, value))
              if (!result.ok) {
                toast({ message: result.reason })
                event.target.value = settings.targetWeightKg.toFixed(1).replace('.', ',')
              }
            }}
          />
          <span className="muted">
            Startgewicht: {settings.startWeightKg.toFixed(1).replace('.', ',')} kg
          </span>
        </div>

        <div className="field">
          <label htmlFor="set-weighday">Wiegetag</label>
          <select
            id="set-weighday"
            value={settings.weighDay}
            onChange={(event) =>
              apply((s) => setWeighDay(s, Number(event.target.value) as Weekday))
            }
          >
            {WEEKDAYS.map((day) => (
              <option key={day.value} value={day.value}>
                {day.label}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="set-goal">Schrittziel</label>
          <select
            id="set-goal"
            value={settings.stepGoal}
            onChange={(event) =>
              apply((s) => setStepGoal(s, Number(event.target.value) as StepGoal))
            }
          >
            {STEP_GOALS.map((goal) => (
              <option key={goal} value={goal}>
                {goal.toLocaleString('de-DE')} · Bonus ab{' '}
                {(goal + STEP_BONUS_OFFSET).toLocaleString('de-DE')}
              </option>
            ))}
          </select>
        </div>

        <div className="section-title">
          <span>Urlaubsmodus</span>
        </div>
        <div className="row">
          <div className="field">
            <label htmlFor="vac-from">Von</label>
            <input
              id="vac-from"
              type="date"
              min={toAppDate(new Date())}
              value={vacationFrom}
              onChange={(event) => setVacationFrom(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="vac-to">Bis</label>
            <input
              id="vac-to"
              type="date"
              min={vacationFrom || toAppDate(new Date())}
              value={vacationTo}
              onChange={(event) => setVacationTo(event.target.value)}
            />
          </div>
        </div>
        {vacationGate && !vacationGate.allowed ? (
          <span className="muted" style={{ color: 'var(--amber)' }}>
            {vacationGate.reason}
          </span>
        ) : (
          <span className="muted">
            Alle Tage im Bereich sind regelfrei und zählen nicht gegen das Wochenlimit. Nur ab
            heute vorwärts setzbar.
          </span>
        )}
        <div className="row">
          <button className="btn ghost" onClick={applyVacation}>
            Setzen
          </button>
          <button
            className="btn ghost"
            onClick={() => {
              applyState((s) => clearVacation(s))
              setVacationFrom('')
              setVacationTo('')
              toast({ message: 'Urlaubsmodus aufgehoben.' })
            }}
          >
            Aufheben
          </button>
        </div>

        <div className="section-title">
          <span>Erinnerungen</span>
        </div>
        <div className="switch">
          <label htmlFor="reminders">Hinweise beim Öffnen der App</label>
          <input
            id="reminders"
            type="checkbox"
            checked={settings.remindersEnabled}
            onChange={(event) => apply((s) => setRemindersEnabled(s, event.target.checked))}
          />
        </div>
        <div className="row">
          <div className="field">
            <label htmlFor="rem-evening">Tages-Check ab</label>
            <input
              id="rem-evening"
              type="time"
              value={settings.reminderEveningTime}
              onChange={(event) =>
                report(
                  apply((s) => setReminderTimes(s, event.target.value, settings.reminderMorningTime)),
                  'Gespeichert.',
                )
              }
            />
          </div>
          <div className="field">
            <label htmlFor="rem-morning">Wiegetag ab</label>
            <input
              id="rem-morning"
              type="time"
              value={settings.reminderMorningTime}
              onChange={(event) =>
                report(
                  apply((s) => setReminderTimes(s, settings.reminderEveningTime, event.target.value)),
                  'Gespeichert.',
                )
              }
            />
          </div>
        </div>
        <span className="muted">
          Web-Apps können keine Benachrichtigungen zu einer festen Uhrzeit planen, solange sie
          geschlossen sind. Statt leerer Versprechen erinnert dich die App beim Öffnen: abends an
          den Tages-Check, am Wiegetag ans Wiegen.
        </span>

        <div className="section-title">
          <span>Backup</span>
        </div>
        <button className="btn ghost" onClick={exportBackup}>
          Exportieren
        </button>
        <button className="btn ghost" onClick={() => fileInput.current?.click()}>
          Importieren
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            setPendingImport(await file.text())
          }}
        />
        <span className="muted">
          {settings.lastBackupAt
            ? `Letztes Backup: ${new Date(settings.lastBackupAt).toLocaleDateString('de-DE')}`
            : 'Noch kein Backup gemacht.'}
        </span>

        <div className="section-title">
          <span>Gefahrenzone</span>
        </div>
        <button className="btn danger" onClick={() => setConfirmWipe(true)}>
          Alle Daten löschen
        </button>

        <span className="muted center" style={{ marginTop: 8 }}>
          Unter 100 · Version {__APP_VERSION__} · alle Daten auf diesem Gerät
        </span>

        <button className="btn ghost" onClick={onClose}>
          Schließen
        </button>
      </Sheet>

      <ConfirmSheet
        open={pendingImport !== undefined}
        title="Backup einspielen?"
        body="Ersetzt alle aktuellen Daten auf diesem Gerät. Das lässt sich nicht rückgängig machen."
        confirmLabel="Ersetzen"
        danger
        onConfirm={() => {
          if (pendingImport) applyImport(pendingImport)
          setPendingImport(undefined)
        }}
        onCancel={() => setPendingImport(undefined)}
      />

      <ConfirmSheet
        open={confirmWipe}
        title="Wirklich alles löschen?"
        body="Punkte, Tage, Einlösungen und Gewichte. Ohne Backup ist das endgültig."
        confirmLabel="Ja, alles löschen"
        danger
        onConfirm={() => {
          void wipe()
          setConfirmWipe(false)
          onClose()
          toast({ message: 'Alles gelöscht.' })
        }}
        onCancel={() => setConfirmWipe(false)}
      />
    </>
  )
}
