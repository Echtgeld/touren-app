# Summit am PC

Die Seite ist dieselbe App, übersetzt mit react-native-web. Es gibt keinen zweiten Code für die Seiten.

## Aufbau

- `metro.config.js` ersetzt im Web die iPhone-Module durch gleichnamige Module in `src/web/shims` (Karte: MapLibre GL JS, Datenbank: sql.js, Dateien, Teilen, Bild einer Ansicht).
- Dateien mit der Endung `.web.ts(x)` gelten nur am PC.
- Die Datenbank liegt im Speicher und wird im Browser (IndexedDB) gesichert. Wer die Browserdaten löscht, löscht auch die Touren am PC. Es darf nur ein Fenster offen sein.
- `src/components/AppShell.web.tsx`: Seitenleiste (PC-Ansicht) oder Handy-Rahmen.
- `scripts/web-file.mjs` packt den Bau in eine Datei. Auf `file://` darf eine Seite ihre Adresse nicht ändern, deshalb liest der Router sie aus `window.summitLocation` (siehe `public/index.html`). Nach einem Update von expo-router prüfen, ob „Zurück“ im Browser noch geht.

## Version

`scripts/web-vendor.mjs` schreibt vor jedem Bau Datum und Uhrzeit nach `src/buildInfo.web.ts` (nicht in Git). Angezeigt wird die Version unten in der Seitenleiste und ganz unten in den Einstellungen.

Der Dateiname trägt dieselbe Version (`scripts/web-file.mjs`). In Chrome und Edge teilen sich alle Dateien auf `file://` einen Speicher, die Touren bleiben also auch unter neuem Namen da (mit Chromium geprüft). Firefox trennt den Speicher je Datei, dort muss man über eine Sicherung umziehen.

## Karten

Alle Karten laufen über `src/components/AppMap.tsx` (Kompass und eigener Maßstab, überall gleich). Plus und Minus gibt es nur in der PC-Ansicht. Die Quellenangabe steht am PC 5 Sekunden als Text da und klappt dann zum i-Knopf ein. Der i-Knopf muss bleiben: OpenStreetMap und Esri verlangen, dass die Quelle auffindbar ist.

## Nur am iPhone

Aufzeichnen, Nachfahren, Offline-Karten, Fotos, Spracheingabe. „Teilen“ öffnet am PC für Bilder und Filme den Teilen-Dialog von Windows (`navigator.share`), sonst wird heruntergeladen. GPX lässt Chromium beim Teilen nicht zu (feste Liste in `share_service_impl.cc`), deshalb wird es gespeichert. Für „Als Film teilen“ wählt man die Fotos am PC selbst aus.

## Abgleich über WLAN

- Das iPhone öffnet auf der Seite „Mit PC abgleichen“ einen kleinen Server (Port 8765, `src/lib/syncServer.ts`). Er läuft nur, solange die Seite offen ist, und nicht während einer Aufzeichnung.
- Der PC meldet sich mit einem sechsstelligen Code an. Nach 10 falschen Versuchen gibt es einen neuen Code. Die Übertragung im WLAN ist nicht verschlüsselt.
- Zum Prüfen der Verbindung am PC `http://<Adresse vom iPhone>:8765/` öffnen, dann muss „Summit am iPhone ist erreichbar“ erscheinen.
- Am iPhone läuft der Code in Hermes. Dort liefert `Buffer.subarray` keinen Buffer, für Text immer `slice` nehmen (Ursache des ersten Fehlers beim Abgleich, bis 00.00.74).
- Jede Tour, Planung, Sammlung und Sportart hat eine feste Kennung (`uid`) und eine Änderungszeit (`changed_at`), Gelöschtes steht in `deleted`. Übertragen wird nur, was sich geändert hat (`src/lib/syncDb.ts`).
- Bei doppelten Änderungen gewinnt die neuere. Dafür müssen die Uhren beider Geräte stimmen.
