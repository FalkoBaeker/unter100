// Zentraler Zustand: lädt beim Start aus IndexedDB, schreibt nach jeder
// Mutation zurück. Die Fachlogik bleibt rein – hier lebt nur die Anbindung.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { toAppDate } from '../domain/appDay'
import { createInitialState } from '../domain/state'
import type { AppState, Result } from '../domain/types'
import { db } from '../db/database'
import { clearAll, loadState, persistState, requestPersistentStorage } from '../db/repository'
import { useToast } from '../ui/components'

type Mutation = (state: AppState, now: Date) => Result<AppState>
type PlainMutation = (state: AppState, now: Date) => AppState

interface StoreValue {
  ready: boolean
  state: AppState
  /** Tickt minutengenau für die Anzeige. Mutationen nutzen die echte Zeit. */
  now: Date
  appDate: string
  apply: (mutation: Mutation) => Result<AppState>
  applyState: (mutation: PlainMutation) => void
  replaceAll: (next: AppState) => void
  wipe: () => Promise<void>
  /** true, solange der letzte Schreibversuch fehlgeschlagen ist. */
  persistFailed: boolean
  dayJustChanged: boolean
  acknowledgeDayChange: () => void
}

const StoreContext = createContext<StoreValue | undefined>(undefined)

/**
 * Hält die Uhrzeit für die Anzeige aktuell. Geprüft wird alle zehn Sekunden,
 * neu gerendert aber nur beim Minutenwechsel: alles Sichtbare, was von der Zeit
 * abhängt – App-Tag-Grenze, Erinnerungsfenster, ablaufendes Undo – ist
 * minutengenau. Ein Rerender alle fünf Sekunden wäre reine Verschwendung.
 */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const tick = () => {
      setNow((prev) => {
        const next = new Date()
        const sameMinute =
          Math.floor(next.getTime() / 60_000) === Math.floor(prev.getTime() / 60_000)
        return sameMinute ? prev : next
      })
    }

    const interval = window.setInterval(tick, 10_000)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('focus', tick)

    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('focus', tick)
    }
  }, [])

  return now
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const toast = useToast()
  const [state, setState] = useState<AppState>(createInitialState)
  const [ready, setReady] = useState(false)
  const [persistFailed, setPersistFailed] = useState(false)
  const [dayJustChanged, setDayJustChanged] = useState(false)
  /** Immer der neueste Zustand, auch innerhalb älterer Closures. */
  const stateRef = useRef(state)

  const now = useNow()
  const appDate = toAppDate(now)
  const lastAppDate = useRef(appDate)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const loaded = await loadState(db())
      if (cancelled) return
      stateRef.current = loaded
      setState(loaded)
      setReady(true)
      void requestPersistentStorage()
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    if (lastAppDate.current === appDate) return
    lastAppDate.current = appDate
    setDayJustChanged(true)
  }, [appDate, ready])

  const save = useCallback(
    (next: AppState) => {
      stateRef.current = next
      setState(next)
      void persistState(db(), next).then(
        () => setPersistFailed(false),
        (error: unknown) => {
          // Stiller Fehlschlag wäre hier fatal: der Nutzer hakt weiter ab und
          // verliert beim nächsten Laden alles, ohne je gewarnt worden zu sein.
          console.error('Speichern fehlgeschlagen', error)
          setPersistFailed(true)
          toast({ message: 'Konnte nicht speichern. Bitte ein Backup exportieren.' })
        },
      )
    },
    [toast],
  )

  const apply = useCallback(
    (mutation: Mutation): Result<AppState> => {
      // Zwei Feinheiten:
      // - `new Date()` statt des getickten `now`, sonst landet ein Haken um
      //   03:59:58 im falschen App-Tag.
      // - `stateRef` statt `state`, damit auch ein spät ausgelöster Callback
      //   auf dem aktuellen Stand rechnet und keine Änderung überschreibt.
      const result = mutation(stateRef.current, new Date())
      if (result.ok) save(result.value)
      return result
    },
    [save],
  )

  const applyState = useCallback(
    (mutation: PlainMutation) => {
      save(mutation(stateRef.current, new Date()))
    },
    [save],
  )

  const wipe = useCallback(async () => {
    await clearAll(db())
    const empty = createInitialState()
    stateRef.current = empty
    setState(empty)
    setPersistFailed(false)
  }, [])

  const value = useMemo<StoreValue>(
    () => ({
      ready,
      state,
      now,
      appDate,
      apply,
      applyState,
      replaceAll: save,
      wipe,
      persistFailed,
      dayJustChanged,
      acknowledgeDayChange: () => setDayJustChanged(false),
    }),
    [ready, state, now, appDate, apply, applyState, save, wipe, persistFailed, dayJustChanged],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext)
  if (!value) throw new Error('useStore außerhalb des StoreProvider benutzt')
  return value
}
