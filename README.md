# Touren

Eine private App für Outdoor-Touren auf dem iPhone. Sie zeichnet Touren per GPS auf und zeigt Archiv und Statistik.
Alle Daten bleiben auf dem Gerät, es gibt kein Konto und keinen Server.

- **Karten:** [OpenFreeMap](https://openfreemap.org) (OpenStreetMap-Daten)
- **Technik:** Expo SDK 55 / React Native, MapLibre, expo-location, expo-sqlite
- **Installation:** Die App wird bei jeder Änderung automatisch auf GitHub gebaut (Tab *Actions*). Die fertige `Touren.ipa` wird mit Sideloadly aufs iPhone gespielt, siehe [docs/installation.md](docs/installation.md).

## Am PC

`npm ci && npm run web:datei` baut die App als eine einzige Datei: `dist/Summit-PC <Datum> <Uhrzeit>.html`, der Name trägt die Version. Doppelklick genügt, ein Server ist nicht nötig.
`npm run web` startet sie zum Entwickeln. Aufbau und Abgleich: [docs/pc-seite.md](docs/pc-seite.md).

## Fahrplan

1. Grundlage: App-Gerüst, Design, automatischer Bau ✔
2. Aufzeichnung: Live-Karte, Höhe, Höhenmeter, Bewegungszeit, Hintergrund-GPS, Tourdetails mit Höhen- und Geschwindigkeitsprofil ✔
3. Archiv und Statistik: Tourenliste, Profile, Auswertung nach Tag/Woche/Monat/Jahr, GPX-Export
