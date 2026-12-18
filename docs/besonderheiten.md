# Besonderheiten der Umsetzung

Hier steht, wie Summit seine Werte berechnet und warum: welche Filter es gibt, wie sie eingestellt sind und woran sie abgestimmt wurden. Neue Filter und Kniffe kommen jeweils mit einem eigenen Abschnitt dazu.

Die Berechnungen stehen in `src/lib/geo.ts` (Kennzahlen, Profile, Filter) und `src/lib/mapMatch.ts` (Spur an Wege anpassen). Ändert sich eine Berechnung, wird `STATS_VERSION` in `src/lib/db.ts` hochgezählt. Dann rechnet die App beim nächsten Start alle gespeicherten Touren neu.

## Übersicht der Filter

Reihenfolge, in der die aufgezeichneten Punkte verarbeitet werden (`usablePoints`):

| Schritt | Was | Einstellung |
|---|---|---|
| 1 | Ungenaue Punkte weglassen | Genauigkeit schlechter als 35 m |
| 2 | Sprünge mit unmöglichem Tempo | mehr als 50 m und schneller als 160 km/h zum vorigen Punkt |
| 3 | Kurze Doppel-Ortungen, die wegspringen | weniger als 2 s nach dem vorigen Punkt und mehr als 3 × Tempo (vom vorigen zum nächsten Punkt) + 3 m/s |
| 4 | Spitzen (hin und gleich zurück) | beide Teilstücke über 20 m, direkter Weg unter 40 % davon |
| 5 | Stillstand-Zittern | 60 s innerhalb von 12 m = Stillstand, weiter erst ab 25 m Entfernung |

Danach werden Distanz, Zeit, Höhenmeter und Tempo berechnet.

## Tempo glätten (Tempo-Verlauf und Max. Tempo)

Stand: Dezember 2026, PR 3.

### Problem

Bei einer Wanderung am 18.12.2026, die gleichzeitig mit Summit und Komoot aufgezeichnet wurde, passten Distanz und Zeit gut, das Tempo aber nicht:

- Summit zeigte im Tempo-Verlauf Spitzen bis 13,5 km/h, Komoot einen ruhigen Verlauf um 6–7 km/h.
- Das Max. Tempo von Summit lag bei 92,6 km/h.

### Ursachen

1. **Glättung über Punkte statt über Zeit.** Das Tempo wurde über ±3 Punkte gemittelt. Summit speichert alle 1–3 s einen Punkt, Komoot exportiert etwa alle 6 s einen. Die gleiche Punktzahl ist bei Summit also nur ein paar Sekunden lang, und das GPS-Zittern von ein paar Metern schlägt voll auf das Tempo durch.
2. **Doppelte Ortungen.** iOS liefert manchmal zwei Ortungen kurz hintereinander, z. B. im Abstand von 0,36 s und 9 m auseinander. Das ergibt rechnerisch 92 km/h.
3. **Max. Tempo aus einem einzelnen Punkt.** Es kam aus der GPS-Geschwindigkeit oder dem Abstand zweier Punkte, also ohne jede Glättung.

### Vorgehen

1. Beide GPX-Dateien eingelesen und mit den Funktionen der App (`computeStats`, `buildProfile`) nachgerechnet.
2. Für beide Aufzeichnungen das Tempo über verschiedene Fenster berechnet, alle 5 s verglichen und gemessen, wie weit die Kurven auseinanderliegen (RMS) und wie hoch die Spitzen sind.
3. Weil es außer Wandern auch Rad, Rennrad und Mountainbike gibt, zusätzlich eine Radfahrt simuliert: 1 Punkt pro Sekunde, GPS-Fehler von etwa 3 m (langsam wandernd wie echtes GPS) plus 1 m Zittern, mit diesem Ablauf: 2 min 20 km/h, in 20 s auf 60 km/h beschleunigen, 40 s 60 km/h, in 8 s auf 15 km/h bremsen (Kehre), 30 s 15 km/h, dann auf 30 km/h.

### Ergebnis Wanderung (Summit gegen Komoot, gleiche Tour)

| Fenster | Abstand der Kurven | Spitze Summit | Spitze Komoot |
|---|---|---|---|
| ±3 Punkte (alt) | – | 13,5 km/h (Max. 92,6) | – |
| fest 30 s | 0,42 km/h | 8,9 km/h | 7,3 km/h |
| fest 45 s | 0,34 km/h | 7,8 km/h | 7,3 km/h |
| 80 m (10–60 s) | 0,35 km/h | 8,0 km/h | 7,3 km/h |
| **100 m (10–60 s)** | **0,31 km/h** | **7,9 km/h** | **7,3 km/h** |
| 120 m (10–60 s) | 0,30 km/h | 7,7 km/h | 7,2 km/h |

### Ergebnis Radfahrt (Simulation, Wahrheit bekannt)

| Fenster | Abweichung (RMS) | Max. Tempo (wahr: 60) | bei 60 km/h | beim Bremsen (wahr: ca. 26) | nach der Kehre (wahr: 15) |
|---|---|---|---|---|---|
| ±3 Punkte (alt) | 2,2 km/h | 64,0 | 61 | 27 | 16 |
| fest 45 s | 5,0 km/h | 59,8 | 47 | 36 | 23 |
| **100 m (10–60 s)** | **1,9 km/h** | **62,7** | **60** | **31** | **16** |

Ein festes Zeitfenster, das zu Fuß gut passt, ist auf dem Rad viel zu lang: Es bügelt Abfahrten und Bremsungen weg. Deshalb hängt das Fenster an der Strecke.

### Umsetzung

`smoothSpeeds` in `src/lib/geo.ts`:

- Für jeden Punkt wird zuerst das grobe Tempo über 60 s bestimmt.
- Daraus wird die Fensterlänge berechnet: so lang, dass etwa **100 m** hineinpassen, aber mindestens **10 s** und höchstens **60 s**. Zu Fuß mit 6–7 km/h sind das etwa 55 s, auf dem Rad mit 30 km/h 12 s, bei 60 km/h 10 s.
- Das Tempo am Punkt ist die Strecke in diesem Fenster geteilt durch die Zeit. Die Strecke an den Fenstergrenzen wird zwischen den Punkten interpoliert, damit es nicht auf die Punktabstände ankommt.
- Das Fenster endet an Pausen und an Lücken über 60 s. Am Rand wird es zur anderen Seite verschoben, damit es gleich lang bleibt.
- **Max. Tempo** ist der höchste Wert dieser geglätteten Kurve.
- Die Fensterlänge wird bewusst aus dem groben 60-s-Tempo bestimmt und nicht aus dem Fenster selbst: Sonst macht GPS-Zittern die Strecke länger, das Fenster dadurch kürzer und das Tempo noch höher (getestet: Spitze 8,7 statt 7,9 km/h).

Warum 100 m: Der GPS-Fehler von ein paar Metern ist dann im Verhältnis zur Strecke bei jeder Geschwindigkeit gleich klein (etwa 3–5 %). Die Untergrenze von 10 s hält schnelle Abfahrten noch ruhig, die Obergrenze von 60 s verhindert, dass langsames Bergaufgehen über Minuten verschmiert.

### Was gleich bleibt

- **Ø-Tempo** = Distanz ÷ Bewegungszeit, unverändert. Bei der Vergleichstour misst Summit 3,32 km und Komoot 3,20 km, deshalb ist das Ø-Tempo bei Summit 6,8 km/h und bei Komoot 6,6 km/h. Komoot glättet offenbar auch die Spur selbst.
- **Tempo beim Aufzeichnen** zeigt weiter die aktuelle GPS-Geschwindigkeit des iPhones.

### Stellschrauben

| Konstante | Wert | Wirkung |
|---|---|---|
| `SPEED_DIST` | 100 m | größer = ruhiger, aber träger |
| `SPEED_MIN_T` | 10 s | kleiner = Spitzen auf dem Rad genauer, aber unruhiger |
| `SPEED_MAX_T` | 60 s | größer = langsame Abschnitte ruhiger |
| `SHORT_DT` | 2 s | bis zu diesem Abstand werden Doppel-Ortungen geprüft |

## Weitere Berechnungen

- **Bewegungszeit:** Ein Stück zählt, wenn man schneller als 0,6 m/s (ca. 2 km/h) war und die Lücke höchstens 60 s lang ist. Längere Lücken zählen nur, wenn man dabei zwischen 0,6 und 15 m/s vorangekommen ist (fehlende GPS-Punkte).
- **Höhenmeter:** Höhe über ±5 Punkte gemittelt, gezählt wird erst ab 4 m Änderung (filtert GPS-Rauschen).
- **Steigung im Höhenprofil:** über ±40 m gemittelt, Farben ab 8 %, 12 % und 18 % wie bei Komoot.
- **Spur an Wege anpassen:** Nach dem Beenden geht die Spur an den Valhalla-Dienst der FOSSGIS (OpenStreetMap). Passen weniger als die Hälfte der Punkte, bleibt der Abschnitt wie aufgezeichnet. Eingefügte Wegpunkte bekommen eine Zeit, die zwischen den Nachbarpunkten interpoliert ist. Die Original-Spur bleibt gespeichert.
