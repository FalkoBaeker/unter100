// Datumsarithmetik des App-Tags. Durchgängig lokale Gerätezeit, nie UTC (§2):
// eine UTC-Konvertierung würde Tage verschieben.

import { DAY_START_HOUR } from './rules'

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

export function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/**
 * App-Tag eines Zeitpunkts. Vor 04:00 zählt der Vortag (§3.1).
 *
 * Bewusst über die lokalen Wanduhr-Felder statt über Millisekunden-Subtraktion:
 * an den beiden Zeitumstellungs-Nächten läge `t - 4h` sonst auf der falschen
 * Seite der Grenze.
 */
export function toAppDate(at: Date): string {
  const shift = at.getHours() < DAY_START_HOUR ? -1 : 0
  return ymd(new Date(at.getFullYear(), at.getMonth(), at.getDate() + shift))
}

/** Mittags-Anker: hält reine Datumsarithmetik von den DST-Kanten fern. */
export function parseAppDate(appDate: string): Date {
  const parts = appDate.split('-').map(Number)
  const y = parts[0] ?? 1970
  const m = parts[1] ?? 1
  const d = parts[2] ?? 1
  return new Date(y, m - 1, d, 12, 0, 0, 0)
}

export function addDays(appDate: string, delta: number): string {
  const d = parseAppDate(appDate)
  return ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta))
}

/** Wochentag des App-Tags, 0 = Sonntag. */
export function weekdayOf(appDate: string): number {
  return parseAppDate(appDate).getDay()
}

/**
 * Montag der App-Woche. Die Woche läuft Montag 04:00 bis Montag 03:59 (§3.4);
 * weil sie auf App-Tagen rechnet, fällt der Versatz automatisch richtig.
 */
export function weekStartOf(appDate: string): string {
  const sinceMonday = (weekdayOf(appDate) + 6) % 7
  return addDays(appDate, -sinceMonday)
}

export function isSameWeek(a: string, b: string): boolean {
  return weekStartOf(a) === weekStartOf(b)
}

/** Realer Zeitpunkt, an dem ein App-Tag beginnt: lokal 04:00. */
export function dayStartsAt(appDate: string): Date {
  const d = parseAppDate(appDate)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), DAY_START_HOUR, 0, 0, 0)
}

/** Nächste 04:00-Grenze nach `at` – Basis für den Tageswechsel-Watcher (§6.5). */
export function nextDayBoundary(at: Date): Date {
  return dayStartsAt(addDays(toAppDate(at), 1))
}

export function isBetween(appDate: string, from: string, to: string): boolean {
  return appDate >= from && appDate <= to
}

export function daysBetween(from: string, to: string): number {
  const a = parseAppDate(from).getTime()
  const b = parseAppDate(to).getTime()
  return Math.round((b - a) / 86_400_000)
}

const LONG_DATE = new Intl.DateTimeFormat('de-DE', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})

const SHORT_DATE = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' })

/** "Dienstag, 28. Juli" für die Kopfzeile des Heute-Tabs (§4.1). */
export function formatLong(appDate: string): string {
  return LONG_DATE.format(parseAppDate(appDate))
}

export function formatShort(appDate: string): string {
  return SHORT_DATE.format(parseAppDate(appDate))
}
