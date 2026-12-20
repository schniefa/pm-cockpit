# PM-Cockpit

Ein Cockpit zur Steuerung von Projekten. Die ganze App steckt in einer einzigen Datei, `index.html`. Sie läuft im Browser, ohne Installation, ohne Server und ohne Anmeldung.

**Im Browser öffnen:** https://schniefa.github.io/pm-cockpit/

## Was es kann

- Je Projekt ein eigenes Cockpit. Kennzahlen verschiedener Projekte werden nicht vermischt.
- Eigene Einschätzung und Daten-Ampel nebeneinander. Abweichungen werden sichtbar, aber nicht überschrieben.
- Endtermin, Budget und Personentage im Toleranzkorridor.
- Arbeitspakete, Meilensteine mit Trend, Phasenfreigaben und geschützte Baseline.
- Offene Punkte, Entscheidungen, Risiken, Issues, Annahmen und Änderungsanträge.
- Abhängigkeiten zu anderen Projekten mit Puffer und Zusage-Status.
- Stakeholder, Rollen (RACI), Kommunikation, Veränderung (ADKAR) und Nutzen.
- Suche über alle Einträge und Aktionen mit Strg+K.
- Einrichtungshilfe für neue Projekte, heller und dunkler Modus, auch auf dem Smartphone nutzbar.
- Geführter Wochen-Check und Statusbericht auf einer A4-Seite.

## Wo die Daten liegen

Die Eingaben bleiben im Speicher des verwendeten Browsers. Die App sendet nichts ins Netz, das ist zusätzlich per Content Security Policy gesperrt.

- Die Daten sind nicht verschlüsselt und gehen verloren, wenn die Browserdaten gelöscht werden. Deshalb regelmäßig unter **Einstellungen > Sicherung** sichern.
- Die Webseite und eine lokal geöffnete `index.html` haben getrennte Speicher. Am besten nur eine davon nutzen. Umziehen geht per Sicherung und Import.
- Sicherungsdateien gehören nicht in dieses Repo. `.gitignore` schließt sie aus.

## Entwickeln

Nötig ist nur Node.js, es gibt keine weiteren Pakete.

```
node --test test/*.test.js
node build.mjs
```

| Datei | Inhalt |
|---|---|
| `src/engine.js` | Datenmodell, Rechenregeln, Import und Export |
| `src/app.js` | Oberfläche |
| `src/beispiel.js` | Frei erfundenes Beispielprojekt |
| `src/style.css`, `src/template.html` | Gestaltung und Grundgerüst |
| `test/` | Tests der Rechenregeln |
| `build.mjs` | Fügt alles zu `index.html` zusammen |

`index.html` wird erzeugt. Änderungen immer in `src/` vornehmen.
