import { useCallback, useEffect, useRef, useState } from 'react'
import { StoreProvider, useStore } from './app/store'
import { formatLong } from './domain/appDay'
import { computeStreak } from './domain/streak'
import { ErrorBoundary } from './ui/ErrorBoundary'
import { HistoryTab } from './ui/HistoryTab'
import { Onboarding } from './ui/Onboarding'
import { Reminders } from './ui/Reminders'
import { RulesTab } from './ui/RulesTab'
import { SettingsSheet } from './ui/SettingsSheet'
import { TodayTab } from './ui/TodayTab'
import { UnlocksTab } from './ui/UnlocksTab'
import { Icon, ToastProvider, useTablistKeys, useToast } from './ui/components'
import type { IconName } from './ui/components'

type TabId = 'today' | 'unlocks' | 'history' | 'rules'

const TABS: { id: TabId; label: string; icon: IconName }[] = [
  { id: 'today', label: 'Heute', icon: 'today' },
  { id: 'unlocks', label: 'Freischaltungen', icon: 'unlock' },
  { id: 'history', label: 'Verlauf', icon: 'history' },
  { id: 'rules', label: 'Regelwerk', icon: 'book' },
]

const TAB_IDS = TABS.map((tab) => tab.id)

export function App() {
  // ToastProvider liegt außen, damit auch der Store melden kann – etwa wenn
  // das Schreiben in IndexedDB fehlschlägt.
  return (
    <ErrorBoundary>
      <ToastProvider>
        <StoreProvider>
          <Root />
        </StoreProvider>
      </ToastProvider>
    </ErrorBoundary>
  )
}

function Root() {
  const { ready, state } = useStore()

  if (!ready) {
    return (
      <div className="shell">
        <div className="scroll center" style={{ justifyContent: 'center' }}>
          <span className="muted">Einen Moment …</span>
        </div>
      </div>
    )
  }

  if (!state.settings.onboardingDone) return <Onboarding />
  return <Shell />
}

function Shell() {
  const { state, now, appDate, persistFailed, dayJustChanged, acknowledgeDayChange } = useStore()
  const toast = useToast()
  const [tab, setTab] = useState<TabId>('today')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [weightEntryRequested, setWeightEntryRequested] = useState(false)
  const main = useRef<HTMLElement>(null)

  const streak = computeStreak(state, now)
  const onTabKeys = useTablistKeys(TAB_IDS, setTab)

  // Jeder Tab beginnt oben – sonst landet man mitten in einer fremden Liste.
  useEffect(() => {
    main.current?.scrollTo({ top: 0 })
  }, [tab])

  // §6.5: Beim Wechsel über 04:00 landet die Ansicht auf dem neuen Tag.
  useEffect(() => {
    if (!dayJustChanged) return
    setTab('today')
    toast({ message: 'Neuer Tag!' })
    acknowledgeDayChange()
  }, [dayJustChanged, acknowledgeDayChange, toast])

  // Der Wiegetag-Hinweis führt direkt ins Eingabefeld statt über drei Ebenen.
  // Kein `key` auf dem Tab: der würde beim Zurücksetzen des Flags neu montieren
  // und die Ansicht sofort wieder auf den Kalender werfen.
  const goWeighIn = useCallback(() => {
    setWeightEntryRequested(true)
    setTab('history')
  }, [])

  const consumeWeighIn = useCallback(() => setWeightEntryRequested(false), [])

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <h1>{formatLong(appDate)}</h1>
          {streak > 0 ? (
            <span className="streak">
              <Icon name="flame" size={15} />
              {streak} {streak === 1 ? 'Tag' : 'Tage'} am Stück
            </span>
          ) : (
            <span className="sub">Unter 100</span>
          )}
        </div>
        <button
          className="icon-btn"
          onClick={() => setSettingsOpen(true)}
          aria-label="Einstellungen"
        >
          <Icon name="gear" size={21} />
        </button>
      </header>

      {persistFailed ? (
        <div className="banner" role="alert">
          Änderungen lassen sich gerade nicht speichern. Exportiere ein Backup, bevor du weitermachst.
        </div>
      ) : null}

      <main className="scroll" ref={main}>
        {tab === 'today' ? (
          <>
            <Reminders onWeighIn={goWeighIn} />
            <TodayTab />
          </>
        ) : null}
        {tab === 'unlocks' ? <UnlocksTab /> : null}
        {tab === 'history' ? (
          <HistoryTab weighInPending={weightEntryRequested} onWeighInConsumed={consumeWeighIn} />
        ) : null}
        {tab === 'rules' ? <RulesTab /> : null}
      </main>

      <nav className="tabbar" role="tablist" aria-label="Bereiche">
        {TABS.map((entry) => (
          <button
            key={entry.id}
            role="tab"
            aria-selected={tab === entry.id}
            tabIndex={tab === entry.id ? 0 : -1}
            onKeyDown={(event) => onTabKeys(event, tab)}
            onClick={() => setTab(entry.id)}
          >
            <Icon name={entry.icon} size={21} />
            {entry.label}
          </button>
        ))}
      </nav>

      <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  )
}
