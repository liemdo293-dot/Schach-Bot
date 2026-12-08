# Schach-Roboter

Spiel Schach gegen einen Roboter mit selbst programmierter KI. Installierbare Web-App (PWA), läuft offline und auf dem iPhone wie eine echte App.

## Features

- **Vier Gegner:** Rusti (Anfänger), Bolt (lernend), Cortex (stark), Titan (Meister)
- **Roboter-Gesicht:** Das LED-Display reagiert auf deine Züge: freut sich über Fehler, erschrickt bei starken Zügen, ist am Ende traurig oder triumphiert
- **Tipp:** Der Roboter verrät dir (widerwillig) den besten Zug
- **Einschätzung:** Balken zeigt, wer besser steht, inklusive „Matt in N“
- **Bedienung:** Figuren ziehen oder antippen, Umwandlung mit Auswahl, Zug zurücknehmen, Brett drehen, Tastatur (Pfeile + Enter)
- **Deutsche Notation** (S, L, T, D, K), Partie wird automatisch gespeichert

## Wie die KI denkt

`js/engine.js` ist eine eigene Schach-Engine. Nur die Zugregeln kommen aus [chess.js](https://github.com/jhlywa/chess.js).

- **Alpha-Beta-Suche** mit iterativer Vertiefung (rechnet immer eine Ebene tiefer, bis die Zeit um ist)
- **Ruhesuche:** am Ende werden Schlagfolgen weitergerechnet, damit keine Figur „hängt“
- **Transpositionstabelle:** gleiche Stellungen über andere Zugfolgen werden nicht doppelt berechnet
- **Zugsortierung** (MVV-LVA, Killer-Züge) und **Late Move Reductions** für mehr Tiefe
- **Bewertung:** Material + Figurenfeld-Tabellen, Läuferpaar, Königssicherheit je nach Spielphase
- Schwächere Stufen bekommen absichtlich Zufallsrauschen auf ihre Bewertung, damit sie menschliche Fehler machen

Titan rechnet ca. 90.000 Stellungen pro Sekunde und kommt in 3 s auf etwa 7 Halbzüge Tiefe.

## Installieren

1. Im Repo: **Settings → Pages** → *Deploy from a branch*, Branch `main`, Ordner `/ (root)` → Save
2. Nach ca. einer Minute: `https://<dein-name>.github.io/<repo>/`
3. iPhone (Safari): Teilen → **Zum Home-Bildschirm**

Lokal: `python3 -m http.server`, dann `http://localhost:8000` öffnen.

Nach Änderungen in `sw.js` die `VERSION` hochzählen, sonst zeigt die installierte App die alte Version.

## Lizenzen

- chess.js: BSD-2-Clause (`js/chess.js.LICENSE.txt`)
- Figuren: Cburnett / Wikimedia Commons, CC BY-SA 3.0 (über cm-chessboard), siehe Kommentar in `assets/pieces.svg`
- Schriften: Chakra Petch, Atkinson Hyperlegible, SIL Open Font License (`fonts/`)
