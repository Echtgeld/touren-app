// Kurzanleitung: wird in den Einstellungen angezeigt und kann z. B. per WhatsApp verschickt werden.
// *Sternchen* = fett in WhatsApp
export const GUIDE = `🐝 *Touren – Kurzanleitung*

*Aufzeichnen*
• Unten auf „Aufzeichnen“, Sportart wählen (vorausgewählt ist die vom letzten Mal) und Start tippen
• Das iPhone darf gesperrt in die Tasche, die Aufzeichnung läuft weiter. Dafür beim Standort „Immer“ erlauben.
• Oben nach links wischen: zweite Seite mit aktueller Höhe, Ø-Geschwindigkeit, min. und max. Höhe
• Unten stehen immer Bewegungszeit und Gesamtzeit
• Pause und Weiter jederzeit, „Beenden“ speichert die Tour
• Ebenen-Knopf auf der Karte: Kartentyp wechseln, z. B. Satellit oder Topografisch
• Pfeil oder Griff am Werte-Bereich: Werte ein- und ausklappen, ganz rechts wischen = kleines Höhenprofil
• Stecknadel-Knopf: Markierung setzen, z. B. Aussicht oder Einkehr
• „Auto-Pause“ oben: Du stehst, die Bewegungszeit läuft nicht weiter
• Einstellungen → Aufzeichnung: Sprachansage, Akku-Sparmodus, Hinweis bei Stillstand, Akku-Warnung

*Statistik*
• Oben nach Sportart filtern oder „Alle“, der Filter gilt für die ganze Seite
• Distanz, Zeit, Aufstieg und Anzahl für Tag, Woche, Monat oder Jahr, mit Pfeilen auch frühere Zeiträume
• Prozentzahl: Vergleich mit dem Zeitraum davor
• Darunter „nach Sportart“ mit Balken
• Ziele mit Fortschritt (in den Einstellungen festlegen)
• Kilometer, Höhenmeter und Zeit der letzten Wochen oder Monate, seitlich wischen zum Umschalten
• Gipfel: alle Gipfel, an denen du warst, mit Höhe und Datum
• Persönliche Rekorde, antippen öffnet die Tour
• Ganz unten der Kalender zum Aufklappen

*Gipfel sammeln*
• Führt eine Tour näher als 50 m an einem Gipfel vorbei, wird er gesammelt
• Die Gipfel stehen bei der Tour und auf ihrer Karte
• Gipfel aus OpenStreetMap für Deutschland, Österreich, Schweiz und Südtirol, sie liegen in der App (kein Internet nötig)

*Profil*
• Oben deine Summen, auch je Sportart, darunter „Meine Touren“
• Nach Sammlung filtern, z. B. „Lieblingsrunden“
• Suchen nach Name oder Ort, nach Sportart filtern, sortieren
• „Kartenansicht“: Zahlen zeigen, wie viele Touren dort starten. Zahl antippen, dann unten die Tour wählen.
• Heatmap: alle gefahrenen Wege auf einen Blick
• „Importieren“: GPX-Dateien, z. B. aus Komoot

*Eine Tour ansehen*
• Stift oben: Name, Sportart, Sammlungen, Sterne und Notiz ändern
• Höhenprofil: steile Stücke sind gelb, orange oder rot
• „Fotos suchen“: zeigt deine Fotos von unterwegs, auch auf der Karte
• „Als Bild“: Karte und Werte als Bild teilen, z. B. per WhatsApp
• „Zuschneiden“: Anfang oder Ende abschneiden, wenn du das Beenden vergessen hast
• Ins Diagramm tippen: große Karte mit Cursor, die Stelle wird auf der Karte markiert
• „Nachfahren“: die Tour erscheint beim nächsten Aufzeichnen als Linie auf der Karte
• „GPX“: Tour als Datei teilen

*GPX vom PC übernehmen*
1. iPhone per Kabel an den PC, iTunes öffnen
2. Oben links aufs iPhone-Symbol, links „Dateifreigabe“, dann „Touren“
3. GPX-Dateien ins rechte Feld ziehen
4. In der App: Profil → Importieren → „vom PC übernehmen“

*Einstellungen*
• Profil: Name und Profilbild (Symbol oder eigenes Foto)
• Sammlungen umbenennen oder löschen
• Ziele, Darstellung (hell, dunkel, automatisch)
• Sportarten anlegen, umbenennen, sortieren (Pfeile), entfernen
• Karten: Kartentyp und Offline-Karten für Gegenden ohne Netz
• Ortsnamen ein- oder ausschalten
• Sicherung erstellen und wiederherstellen

*Alle 7 Tage neu installieren*
Mit der kostenlosen Apple-ID läuft die App 7 Tage. Dann mit Sideloadly neu aufspielen, deine Touren bleiben erhalten.

*Gut zu wissen*
Alles bleibt auf dem iPhone, es gibt kein Konto und keinen Server. Ab und zu eine Sicherung machen, das Profil erinnert nach 30 Tagen daran.`;

export type Service = { name: string; what: string; data: string };

/** Verwendete Apps und Dienste mit kurzer Beschreibung */
export const SERVICES: Service[] = [
  { name: 'GitHub', what: 'Speichert den Programmcode und baut daraus die iPhone-App (kostenlos).', data: 'Keine Touren, nur der Code.' },
  { name: 'Sideloadly (PC)', what: 'Spielt die App per Kabel auf das iPhone.', data: 'Deine Apple-ID wird nur zum Signieren an Apple geschickt.' },
  { name: 'Apple-ID (kostenlos)', what: 'Signiert die App, damit das iPhone sie startet. Gilt 7 Tage.', data: 'Keine Touren.' },
  { name: 'iTunes (PC)', what: 'Dateifreigabe: GPX-Dateien vom PC in die App ziehen.', data: 'Bleibt zwischen PC und iPhone.' },
  { name: 'OpenFreeMap / OpenStreetMap', what: 'Karten Standard, Hell, Bunt und Dunkel. Die Gipfel-Liste stammt ebenfalls aus OpenStreetMap und liegt in der App.', data: 'Lädt nur Kartenkacheln, keine Touren.' },
  { name: 'OpenTopoMap', what: 'Topografische Karte mit Höhenlinien.', data: 'Lädt nur Kartenkacheln.' },
  { name: 'Esri World Imagery', what: 'Satellitenbilder.', data: 'Lädt nur Kartenkacheln.' },
  { name: 'Apple Kartendienst', what: 'Ortsname am Start einer Tour, abschaltbar.', data: 'Nur der Startpunkt der Tour.' },
];
