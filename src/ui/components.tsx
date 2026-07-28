// Gemeinsame Bausteine: Icons, Sheets, Toasts. Alle Icons inline als SVG,
// damit offline nichts nachgeladen werden muss (§2).

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'

export type IconName =
  | 'check'
  | 'flame'
  | 'gear'
  | 'today'
  | 'unlock'
  | 'history'
  | 'book'
  | 'left'
  | 'right'
  | 'close'
  | 'lock'
  | 'scale'
  | 'steps'
  | 'meal'
  | 'moon'
  | 'dumbbell'

const PATHS: Record<IconName, string> = {
  check: 'M4 12.5 9 17.5 20 6.5',
  flame: 'M12 22c4 0 7-2.7 7-6.5 0-4.5-4-6-4-10 0 0-3 1.5-3 5 0 1.5-1 2-1.5 2S9 11 9 9c0 0-4 3-4 6.5C5 19.3 8 22 12 22Z',
  gear: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm8.4-2.1.1-1.4-.1-1.4 1.8-1.4-1.7-3-2.2.7a7.7 7.7 0 0 0-2.4-1.4L15.5 3h-3.5l-.4 2.5a7.7 7.7 0 0 0-2.4 1.4l-2.2-.7-1.7 3 1.8 1.4-.1 1.4.1 1.4-1.8 1.4 1.7 3 2.2-.7c.7.6 1.5 1 2.4 1.4l.4 2.5h3.5l.4-2.5a7.7 7.7 0 0 0 2.4-1.4l2.2.7 1.7-3-1.8-1.4Z',
  today: 'M4 8h16M7 3v3m10-3v3M5 21h14a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1Z',
  unlock: 'M7 11V7a5 5 0 0 1 9.5-2M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1Z',
  history: 'M3 12a9 9 0 1 0 3-6.7M3 4v4h4M12 7v5l3.5 2',
  book: 'M5 4h11a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2V4Zm0 0a2 2 0 0 0 2 2h11M9 9h6M9 13h4',
  left: 'M15 5 8 12l7 7',
  right: 'm9 5 7 7-7 7',
  close: 'M6 6l12 12M18 6 6 18',
  lock: 'M8 11V8a4 4 0 0 1 8 0v3M6 11h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z',
  scale: 'M4 20h16M6 20V9l6-4 6 4v11M9.5 9.5 12 13l2.5-3.5',
  steps: 'M7 4c1.7 0 2.6 1.3 2.6 3.2 0 1.7-.6 2.6-.6 4 0 1 .5 1.6.5 2.6 0 1.4-1 2.2-2.5 2.2S4.4 15.2 4.4 13.8c0-1 .5-1.6.5-2.6 0-1.4-.6-2.3-.6-4C4.3 5.3 5.3 4 7 4Zm10 3c1.7 0 2.6 1.3 2.6 3.2 0 1.7-.6 2.6-.6 4 0 1 .5 1.6.5 2.6 0 1.4-1 2.2-2.5 2.2s-2.6-.8-2.6-2.2c0-1 .5-1.6.5-2.6 0-1.4-.6-2.3-.6-4C14.3 8.3 15.3 7 17 7Z',
  meal: 'M4 4v6a3 3 0 0 0 3 3v7m0-16v6M10 4v6M17 4c-1.5 2-2 4-2 6s.7 3 2 3v7',
  moon: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z',
  dumbbell: 'M4 9v6m3-8v10m10-10v10m3-8v6M7 12h10',
}

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

// ---------- Sheet ----------

interface SheetProps {
  open: boolean
  onClose: () => void
  title?: string
  children: ReactNode
}

// `:not([hidden])` schließt versteckte Steuerelemente aus – etwa den
// Datei-Picker im Einstellungs-Sheet, der sonst ein totes Fokusziel wäre.
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function Sheet({ open, onClose, title, children }: SheetProps) {
  const panel = useRef<HTMLDivElement>(null)
  const returnFocusTo = useRef<HTMLElement | null>(null)
  // `onClose` ist an den Aufrufstellen meist eine Inline-Funktion und bekommt
  // bei jedem Render eine neue Identität. Als Effekt-Dependency würde der Trap
  // deshalb bei jedem Tastenanschlag in einem kontrollierten Feld neu aufgebaut
  // und `panel.focus()` risse den Fokus aus dem Feld – am Handy klappt dabei
  // die Tastatur zu. Die Ref hält Escape aktuell, ohne den Effekt neu zu starten.
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return

    // Fokus merken, ins Sheet setzen und beim Schließen zurückgeben – sonst
    // landet man als Tastaturnutzer nach dem Schließen wieder am Seitenanfang.
    // Liegt der Fokus schon im Sheet (ein autofokussiertes Feld), wäre er als
    // Rückkehrziel wertlos: beim Schließen ist das Element aus dem DOM.
    const active = document.activeElement as HTMLElement | null
    returnFocusTo.current = panel.current?.contains(active) ? null : active
    // Bewusst das Sheet selbst und nicht das erste Eingabefeld: sonst klappt
    // auf dem Handy sofort die Tastatur hoch und verdeckt den halben Inhalt.
    panel.current?.focus()

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab' || !panel.current) return

      // Fokus-Falle: Tab läuft im Sheet im Kreis statt dahinter weiterzuwandern.
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      if (!first || !last) return

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      // isConnected: das Element kann inzwischen mit verschwunden sein, etwa
      // wenn das Schließen des Sheets auch den Öffner-Knopf entfernt hat.
      if (returnFocusTo.current?.isConnected) returnFocusTo.current.focus()
    }
  }, [open])

  if (!open) return null

  return (
    <div className="scrim" onClick={onClose} role="presentation">
      <div
        ref={panel}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="grabber" />
        {title ? <h2>{title}</h2> : null}
        {children}
      </div>
    </div>
  )
}

/**
 * Pfeiltasten-Navigation für Tablisten (WAI-ARIA): Links/Rechts wechselt, Pos1
 * und Ende springen an den Rand.
 */
export function useTablistKeys<T extends string>(values: readonly T[], onChange: (value: T) => void) {
  return useCallback(
    (event: ReactKeyboardEvent, current: T) => {
      const index = values.indexOf(current)
      if (index < 0) return

      const next =
        event.key === 'ArrowRight' ? (index + 1) % values.length
        : event.key === 'ArrowLeft' ? (index - 1 + values.length) % values.length
        : event.key === 'Home' ? 0
        : event.key === 'End' ? values.length - 1
        : -1

      if (next < 0) return
      event.preventDefault()
      const target = values[next]
      if (target) onChange(target)
    },
    [values, onChange],
  )
}

interface ConfirmProps {
  open: boolean
  title: string
  body?: ReactNode
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmSheet({
  open,
  title,
  body,
  confirmLabel,
  danger,
  onConfirm,
  onCancel,
}: ConfirmProps) {
  return (
    <Sheet open={open} onClose={onCancel} title={title}>
      {typeof body === 'string' ? <p>{body}</p> : body}
      <button className={danger ? 'btn danger' : 'btn primary'} onClick={onConfirm}>
        {confirmLabel}
      </button>
      <button className="btn ghost" onClick={onCancel}>
        Abbrechen
      </button>
    </Sheet>
  )
}

// ---------- Segmented control ----------

interface SegmentedProps<T extends string> {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}

export function Segmented<T extends string>({ value, options, onChange }: SegmentedProps<T>) {
  const values = useMemo(() => options.map((option) => option.value), [options])
  const onKeyDown = useTablistKeys(values, onChange)

  return (
    <div className="segmented" role="tablist">
      {options.map((option) => (
        <button
          key={option.value}
          role="tab"
          aria-selected={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          onKeyDown={(event) => onKeyDown(event, value)}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** Fortschrittsbalken für Sparziele und den Weg zum Zielgewicht. */
export function ProgressBar({ fraction, tone }: { fraction: number; tone?: 'amber' }) {
  const percent = Math.round(Math.max(0, Math.min(1, fraction)) * 100)
  return (
    <div className="bar" data-tone={tone}>
      <div className="fill" style={{ width: `${percent}%` }} />
    </div>
  )
}

// ---------- Toast ----------

interface Toast {
  id: number
  message: string
  actionLabel?: string
  onAction?: () => void
}

const ToastContext = createContext<((toast: Omit<Toast, 'id'>) => void) | undefined>(undefined)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | undefined>()

  const show = useCallback((next: Omit<Toast, 'id'>) => {
    setToast({ ...next, id: Date.now() })
  }, [])

  useEffect(() => {
    if (!toast) return
    // Einlöse-Toasts mit Rückgängig-Knopf bleiben länger stehen.
    const ms = toast.onAction ? 8000 : 3200
    const timer = window.setTimeout(() => setToast(undefined), ms)
    return () => window.clearTimeout(timer)
  }, [toast])

  const value = useMemo(() => show, [show])

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast ? (
        <div className="snackbar" role="status">
          <span className="msg">{toast.message}</span>
          {toast.actionLabel && toast.onAction ? (
            <button
              onClick={() => {
                toast.onAction?.()
                setToast(undefined)
              }}
            >
              {toast.actionLabel}
            </button>
          ) : null}
        </div>
      ) : null}
    </ToastContext.Provider>
  )
}

export function useToast() {
  const show = useContext(ToastContext)
  if (!show) throw new Error('useToast außerhalb des ToastProvider benutzt')
  return show
}
