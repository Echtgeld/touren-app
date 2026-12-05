# Touren-App aufs iPhone bringen (kostenlos, mit Sideloadly)

Du brauchst: einen Windows-PC, ein USB-Kabel für dein iPhone und deine normale Apple-ID.
Schritt 1 bis 3 machst du nur einmal.

## 1. PC vorbereiten (einmalig)

1. Falls du iTunes oder iCloud aus dem **Microsoft Store** installiert hast: deinstallieren.
2. Die **Web-Versionen** von Apple installieren (die braucht Sideloadly):
   - iTunes 64-Bit: https://www.apple.com/itunes/download/win64
   - iCloud: Link auf https://sideloadly.io unter „Windows“
3. **Sideloadly** herunterladen und installieren: https://sideloadly.io
4. PC neu starten.

## 2. iPhone vorbereiten (einmalig)

1. iPhone per USB an den PC anschließen, entsperren und bei „Diesem Computer vertrauen?“ auf **Vertrauen** tippen.
2. iTunes einmal öffnen, damit das iPhone erkannt wird.
3. Den **Entwicklermodus** schaltest du erst später ein (siehe Schritt 5). Der Schalter erscheint erst, nachdem Sideloadly einmal eine App aufgespielt hat.

## 3. App herunterladen

1. Öffne https://github.com/Echtgeld/touren-app/actions (du musst bei GitHub angemeldet sein).
2. Klicke auf den obersten Eintrag mit grünem Haken ✔.
3. Ganz unten unter **Artifacts** auf **Touren-iPhone-App** klicken. Es lädt eine ZIP-Datei herunter.
4. ZIP-Datei entpacken. Darin liegt **Touren.ipa**.

## 4. Mit Sideloadly installieren

1. Sideloadly öffnen. Oben links sollte dein iPhone stehen.
   **Einmalig:** auf das Zahnrad ⚙ neben dem iPhone klicken und bei *Anisette Authentication* **„Fake2 Anisette“** wählen → OK.
   (Seit Oktober 2026 klappt die Anmeldung bei Apple sonst oft nicht. „Remote“ ist kostenpflichtig.)
2. Bei **Apple ID** deine Apple-ID-E-Mail eintragen.
3. Die Datei **Touren.ipa** auf das große IPA-Symbol links ziehen.
4. Auf **Start** klicken, dein Apple-ID-Passwort und ggf. den Bestätigungscode eingeben.
5. Warten, bis unten „Done“ steht.

## 5. App freigeben (einmalig)

1. **Entwicklermodus** einschalten: *Einstellungen → Datenschutz & Sicherheit* → ganz unten unter „Sicherheit“ → **Entwicklermodus** → an. Das iPhone startet neu, danach „Einschalten“ bestätigen und den Code eingeben.
2. Auf dem iPhone: *Einstellungen → Allgemein → VPN & Geräteverwaltung*.
3. Unter „Entwickler-App“ deine E-Mail antippen → **Vertrauen**.
4. Jetzt die App **Touren** öffnen und den Standortzugriff erlauben.

## Alle 7 Tage: App erneuern

Mit einer kostenlosen Apple-ID läuft die App nach 7 Tagen ab und öffnet sich dann nicht mehr.

- **Automatisch:** Sideloadly erneuert die App selbst, wenn PC und iPhone im selben WLAN sind und Sideloadly am PC läuft (einmal vorher per USB installiert haben).
- **Von Hand:** Schritt 4 wiederholen, mit derselben Apple-ID und derselben Touren.ipa (oder einer neueren).

Deine Touren bleiben erhalten, solange du immer dieselbe Apple-ID verwendest und die App nicht löschst.

## Neue Version installieren

Wenn es ein Update gibt: Schritt 3 und 4 wiederholen. Die neue Version ersetzt die alte, deine Daten bleiben.

## Wenn etwas nicht klappt

| Problem | Lösung |
|---|---|
| Sideloadly zeigt kein Gerät | iTunes und iCloud (Web-Version) neu installieren, PC neu starten, iTunes mit angeschlossenem iPhone öffnen, am iPhone „Vertrauen“ tippen, anderes Kabel probieren |
| „Enter the correct password…“ (-22406) oder „Login failed at apptokens“ (-80046) | Zahnrad ⚙ → *Fake2 Anisette* wählen, Passwort von Hand eintippen |
| „Nicht vertrauenswürdiger Entwickler“ | Schritt 5 machen |
| App öffnet sich kurz und schließt sofort | Sie ist abgelaufen → Schritt 4 wiederholen |
| Fehler wegen zu vieler Apps | Mit kostenloser Apple-ID sind höchstens 3 selbst installierte Apps gleichzeitig erlaubt |

Quellen: https://sideloadly.io und https://sideloadly.io/faq
