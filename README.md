# Unter 100

Habit-Tracker-PWA für ein persönliches Abnehm-Regelwerk. Regeln abhaken, Punkte
sammeln, Freischaltungen einlösen, wöchentlich wiegen. Kein Kalorienzählen, kein
Server, kein Konto — alle Daten bleiben im IndexedDB des Geräts.

## Loslegen

```bash
npm install && npm run dev
```

Läuft auf `http://localhost:5173/unter100/`.

| Befehl | Zweck |
|---|---|
| `npm run dev` | Dev-Server (ohne Service Worker) |
| `npm test` | Testsuite, fest auf `TZ=Europe/Berlin` |
| `npm run build` | Typecheck + Produktions-Build nach `dist/` |
| `npm run preview` | `dist/` ausliefern, inklusive Service Worker |
| `node scripts/make-icons.mjs` | PWA-Icons neu erzeugen |

## Aufbau

```
src/domain/    Fachlogik, UI-frei und vollständig getestet
src/db/        Dexie-Schema und Repository
src/backup/    Export/Import als JSON
src/ui/        React-Oberfläche
src/content/   Das Regelwerk als Markdown
```

Jede Zustandsänderung — auch das Verstellen einer Einstellung — läuft über
`store.apply()` und eine Funktion aus `src/domain`. Die UI baut nirgends selbst
einen neuen Zustand zusammen: `apply` liest aus einer Ref statt aus dem
Render-Closure, sodass auch spät ausgelöste Callbacks (die Snackbar, ein
`onBlur` kurz vor einem Klick) auf dem aktuellen Stand rechnen und keine
parallele Änderung überschreiben.

Die Fachlogik in `src/domain` kennt weder React noch IndexedDB. Jede Mutation
nimmt einen Zustand und einen Zeitpunkt entgegen und gibt einen neuen Zustand
zurück — deshalb sind App-Tag-Grenze, Punktedeckel und Wochenlimits ohne
Systemzeit-Manipulation testbar.

Zwei Entscheidungen, die den Rest tragen:

- **Der Kontostand wird nie gespeichert.** Er ergibt sich immer aus `days` und
  `redemptions`. Der 40er-Deckel ist beim Verdienen in `pointsCredited` /
  `pointsExpired` eingefroren.
- **Mutationen leiten ihren App-Tag aus „jetzt" ab.** Ein vergangenes Datum
  lässt sich gar nicht erst übergeben — „nicht notiert = nicht passiert" ist
  strukturell erzwungen, nicht nur per Prüfung.

## Zeitrechnung

Ein App-Tag läuft von 04:00 bis 03:59 des Folgetages, eine Woche von Montag
04:00 bis Montag 03:59. Durchgängig lokale Gerätezeit, nie UTC. Die Grenze wird
über die Wanduhr-Felder gerechnet, nicht über „Zeitpunkt minus vier Stunden" —
sonst läge sie in den beiden Zeitumstellungsnächten falsch.

## Abweichungen von der Spezifikation

Die Spec v1.0 wurde an dreizehn Stellen korrigiert; die wichtigsten:

- **§8 Erinnerungen.** Geplante lokale Notifications sind im Web ohne
  Push-Server nicht möglich, auf iOS gar nicht. Statt eines Schalters, der
  nichts tut, erinnert die App beim Öffnen (`src/ui/Reminders.tsx`).
- **§5 Datenmodell.** `points` / `expired` konnte einen am Deckel halbierten
  Task nicht abbilden. Ersetzt durch `pointsCredited` / `pointsExpired`.
- **§3.7 Streak.** Zählt ab gestern rückwärts; heute zählt nur additiv. Sonst
  fiele die Flamme jeden Morgen um 04:00 auf null.
- **§3.4 Undo.** Hängt an `redeemedAt` statt an der Snackbar und überlebt damit
  einen App-Neustart innerhalb der fünf Minuten.
- **§3.8 Schrittziel.** Das Bonusziel liegt immer 4.000 Schritte über dem
  Basisziel (6/10, 8/12, 10/14), sonst kollidiert es bei Ziel 10.000.
- **Regel 10** aus dem Regelwerk war ungetrackt: der Heute-Tab zeigt jetzt
  „Training x/3 diese Woche". Reine Anzeige, ohne Sanktion.

- **Regel 4 und 8b** stehen als Spickzettel auf dem Heute-Tab — nachts sucht
  niemand im Regelwerk-Tab nach der Nachtmahlzeit-Liste.
- **Gewichtseinträge sind löschbar.** „Nicht notiert = nicht passiert" (§6.4)
  schützt Punkte vor nachträglicher Erfindung; ein vertippter Messwert ist aber
  keine Regelverletzung, sondern verzieht sonst für immer die Kurve.
- **Fortschritt Start → Ziel** ist sichtbar (Heute kompakt, Gewicht ausführlich).
  Die Spec sammelt `startWeightKg` im Onboarding ein, verwendet es aber nirgends.

Vollständig in der Delta-Tabelle der Abstimmung.

## Bekannte Grenzen

**Datenverlust ist das reale Risiko**, nicht ein Rechenfehler. Als Browser-Tab
räumt Safari IndexedDB nach sieben Tagen Nichtnutzung ab, und
`navigator.storage.persist()` wird dort meist verweigert. Die App erkennt beim
Start, ob sie installiert ist, weist andernfalls darauf hin und mahnt Backups
dann schon nach sieben statt nach dreißig Tagen an.

Schlägt das Schreiben in IndexedDB fehl, erscheint ein Toast und ein Banner
bleibt stehen, bis der nächste Schreibvorgang klappt. Ein stiller Fehlschlag
wäre hier der schlimmste Fall: wochenlang abhaken und beim nächsten Laden ist
alles weg.

## Tests

153 Tests, davon die Akzeptanzkriterien aus §11 der Spec in
`src/domain/acceptance.test.ts`, eins zu eins und in ihrer Reihenfolge.

Kriterium §11.1 (Offline-Betrieb) braucht einen echten Service Worker und ist
manuell nachzuweisen:

```bash
npm run build && npx vite preview --port 4173
```

Seite laden, Server beenden, neu laden — die App muss vollständig weiterlaufen.

## Deployment

GitHub Actions baut bei jedem Push auf `main` und veröffentlicht `dist/` auf
GitHub Pages (`.github/workflows/deploy.yml`). In den Repo-Einstellungen unter
*Pages* als Quelle **GitHub Actions** wählen.

Die base steht in `vite.config.ts` auf `/unter100/` und muss zum Repo-Namen
passen. Wer woanders hostet, ändert sie dort — der Service-Worker-Scope hängt
daran.

**Das Repo ist öffentlich.** Das Regelwerk in `src/content/regelwerk.md` liegt
damit im Bundle und ist über die URL lesbar. Die erfassten Daten — Gewicht,
Punkte, Einlösungen — verlassen das Gerät nie.

## Backup

Einstellungen → Exportieren schreibt `unter100-backup-JJJJ-MM-TT.json` mit allen
Stores. Der Import validiert Kennung und Schema-Version, lehnt neuere Versionen
ab und ersetzt nach doppelter Bestätigung den kompletten Datenbestand.

Es gibt keinen Sync. Browser-Speicher gelöscht oder Gerät gewechselt heißt Daten
weg — die App fragt beim Onboarding und danach alle 30 Tage nach einem Backup.
