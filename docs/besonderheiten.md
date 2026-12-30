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

Stand: 18.12.2026 (PR 3), nachgeschärft am 19.12.2026.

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

### Zweite Runde (19.12.2026): je Sportart, Anfang und Ende

Rückmeldung von Alex: Die Kurve von Komoot ist noch deutlich ruhiger, und die Summit-Kurve fällt am Anfang und am Ende auf 0.

**Sportart:** Zu Fuß darf stärker geglättet werden als auf dem Rad, weil sich das Tempo beim Gehen kaum sprunghaft ändert. Gemessen wurde die Unruhe (mittlere Änderung von einem Wert zum nächsten, alle 10 s) an der Vergleichstour:

| Einstellung zu Fuß | Summit Unruhe | Summit min–max | Abstand zu Komoot |
|---|---|---|---|
| 100 m (10–60 s) | 0,20 km/h | 5,9–7,9 km/h | 0,29 km/h |
| 150 m (20–120 s) | 0,14 km/h | 6,2–7,9 km/h | 0,25 km/h |
| **200 m (20–120 s)** | **0,11 km/h** | **6,1–7,5 km/h** | **0,22 km/h** |
| 300 m (30–150 s) | 0,08 km/h | 6,2–7,3 km/h | 0,20 km/h |

Die Komoot-Kurve hat aus den eigenen Komoot-Punkten eine Unruhe von 0,11 km/h. Mit 200 m ist Summit genauso ruhig. Noch größere Fenster würden kurze Steilstücke beim Wandern verschwinden lassen.

**Anfang und Ende:** Komoot zeigt das Tempo über der Bewegungszeit, Stehen kommt also gar nicht vor. Bei Summit gab es am Anfang zwei Punkte im Stand (vor dem Losgehen) und am Ende knapp eine Minute Stehen mit Punkten im Abstand von 20–30 s. Beides zog die Kurve auf 0 bzw. 4 km/h herunter. Jetzt gilt:

- Ein Halt (mindestens 10 s ohne Bewegung) beendet das Tempo-Fenster wie eine Pause.
- Punkte im Stand (unter 2 km/h) haben im Tempo-Verlauf keinen Wert. Die Kurve beginnt und endet mit dem Gehtempo (Vergleichstour: 6,6 und 6,7 km/h statt 0 und 1,8 km/h).

### Umsetzung

`smoothSpeeds` in `src/lib/geo.ts`, Einstellungen in `SPEED_PARAMS`:

| Sportart | Strecke im Fenster | Fenster | Beispiele |
|---|---|---|---|
| zu Fuß (Wandern, Laufen, alles ohne Rad-Symbol) | 200 m | 20–120 s | Wandern 6,5 km/h ≈ 110 s, Laufen 12 km/h = 60 s |
| Rad (Fahrrad, MTB, Rennrad) | 100 m | 10–60 s | 30 km/h = 12 s, Abfahrt 60 km/h = 10 s |

- Für jeden Punkt wird zuerst das grobe Tempo über das längste Fenster bestimmt.
- Daraus wird die Fensterlänge berechnet: so lang, dass die Strecke hineinpasst, begrenzt auf das Minimum und Maximum der Sportart.
- Das Tempo am Punkt ist die Strecke in diesem Fenster geteilt durch die Zeit. Die Strecke an den Fenstergrenzen wird zwischen den Punkten interpoliert, damit es nicht auf die Punktabstände ankommt.
- Das Fenster endet an Pausen, an Halten (10 s ohne Bewegung) und an Lücken über 60 s. Am Rand wird es zur anderen Seite verschoben, damit es gleich lang bleibt.
- **Max. Tempo** ist der höchste Wert dieser geglätteten Kurve.
- Die Fensterlänge wird bewusst aus dem groben Tempo bestimmt und nicht aus dem Fenster selbst: Sonst macht GPS-Zittern die Strecke länger, das Fenster dadurch kürzer und das Tempo noch höher (getestet: Spitze 8,7 statt 7,9 km/h).
- Welche Sportart zu Fuß oder Rad ist, kommt aus dem Symbol der Sportart (`speedKindOf` in `db.ts`, gleiche Einteilung wie beim Planen und beim Anpassen an die Wege).

Warum nach Strecke: Der GPS-Fehler von ein paar Metern ist dann im Verhältnis zur Strecke bei jeder Geschwindigkeit gleich klein. Die Untergrenze hält schnelle Abfahrten noch ruhig, die Obergrenze verhindert, dass langsames Bergaufgehen über Minuten verschmiert.

### Was gleich bleibt

- **Ø-Tempo** = Distanz ÷ Bewegungszeit, unverändert. Bei der Vergleichstour misst Summit 3,32 km und Komoot 3,20 km, deshalb ist das Ø-Tempo bei Summit 6,8 km/h und bei Komoot 6,6 km/h. Komoot glättet offenbar auch die Spur selbst.
- **Tempo beim Aufzeichnen** zeigt weiter die aktuelle GPS-Geschwindigkeit des iPhones.
- Summit zeigt das Tempo über der **Distanz**, Komoot über der **Bewegungszeit**.

### Stellschrauben

| Konstante | Wert | Wirkung |
|---|---|---|
| `SPEED_PARAMS.fuss` | 200 m, 20–120 s | größer = ruhiger, aber träger |
| `SPEED_PARAMS.rad` | 100 m, 10–60 s | kleineres Minimum = Spitzen genauer, aber unruhiger |
| `STOP_DT` | 10 s | so lange ohne Bewegung = Halt, das Fenster endet |
| `SHORT_DT` | 2 s | bis zu diesem Abstand werden Doppel-Ortungen geprüft |

## Höhe: höchster und tiefster Punkt

Stand: 19.12.2026.

### Problem

Vergleichstour vom 18.12.2026: Summit zeigte höchster Punkt 981 m und tiefster 930 m, Komoot 930 m und 880 m. Der Unterschied war überall gleich, rund 50 m.

### Ursache

Die Hintergrund-Aufzeichnung von expo-location (`EXLocationTaskConsumer` → `EXLocation.m`) liefert auf dem iPhone `ellipsoidalAltitude`, also die Höhe über dem GPS-Ellipsoid. Höhen in Karten beziehen sich auf den Meeresspiegel (Geoid). Der Abstand zwischen beiden heißt Geoid-Höhe und beträgt im Allgäu 47 m, auf Mallorca 49 m, in Norddeutschland rund 40 m.

Nachgeprüft mit einem Geländemodell (AWS Terrain Tiles, Zoomstufe 14) an jedem Punkt der Vergleichstour:

| Aufzeichnung | GPS-Höhe minus Gelände |
|---|---|
| Komoot | im Mittel +0,7 m (Komoot verwendet Geländehöhen) |
| Summit | im Mittel +47,8 m (35 bis 54 m), Geoid-Höhe dort: 47,2 m |

### Lösung in zwei Stufen

1. **Auf Meereshöhe umrechnen (immer, auch ohne Netz).** Der Recorder zieht beim Speichern die Geoid-Höhe ab (`geoidHeight` in `src/lib/geoid.ts`, Modell EGM96 von GeographicLib, in Europa im 1°-Raster, sonst 3°, Abweichung meist unter 1 m). Ältere Aufzeichnungen werden beim ersten Start einmal umgerechnet (`fixGeoidHeights` in `db.ts`, Merker `ele_fix` je Tour). Das gilt nur für Touren, die in der App aufgezeichnet wurden. Importierte GPX-Dateien stimmen schon. Touren aus älteren Sicherungen werden nach dem Einlesen ebenfalls umgerechnet.
2. **Höhen aus dem Geländemodell (wie Komoot, braucht Internet).** Nach dem Beenden und beim Öffnen einer älteren Tour fragt die App alle 20 m entlang der Spur die Geländehöhe beim Valhalla-Dienst der FOSSGIS ab (`/height`, `src/lib/dem.ts`, höchstens 15 s). Diese Höhen ersetzen die GPS-Höhen, zwischen den Stützstellen nach der Zeit interpoliert. Gespeichert in der Tabelle `tour_dem`, die Original-Punkte bleiben unverändert. Fehlen mehr als 10 % der Höhen, bleibt es bei der umgerechneten GPS-Höhe.

### Ergebnis Vergleichstour

| | Aufstieg | Abstieg | Höchster Punkt | Tiefster Punkt |
|---|---|---|---|---|
| Komoot (App) | 40 m | 50 m | 930 m | 880 m |
| Summit bisher | 46 m | 51 m | 981 m | 930 m |
| Summit, Stufe 1 (GPS − Geoid) | 46 m | 51 m | 933 m | 882 m |
| Summit, Stufe 2 (Geländehöhen*) | 41 m | 42 m | 929 m | 886 m |

\* nachgerechnet mit dem AWS-Geländemodell. Valhalla nutzt ein ähnliches Modell, die genauen Werte können um ein paar Meter abweichen. Der Dienst konnte aus der Entwicklungsumgebung nicht direkt getestet werden.

### Achtung bei Updates

Sollte expo-location künftig auch im Hintergrund die Höhe über dem Meer liefern, wäre Stufe 1 doppelt. Dann in `recorder.ts` die Umrechnung entfernen.

## Weitere Berechnungen

- **Bewegungszeit:** Ein Stück zählt, wenn man schneller als 0,6 m/s (ca. 2 km/h) war und die Lücke höchstens 60 s lang ist. Längere Lücken zählen nur, wenn man dabei zwischen 0,6 und 15 m/s vorangekommen ist (fehlende GPS-Punkte).
- **Ø-Tempo beim Aufzeichnen:** erscheint erst ab 100 m Distanz, 60 s Bewegungszeit und 50 m Entfernung vom Start (`avgSpeedReady` in `geo.ts`). Kurz nach dem Start springt das GPS um einige Meter, bei wenigen Sekunden Bewegungszeit ergab das ein viel zu hohes Tempo. Steht man oder ist pausiert, zeigt „Tempo“ 0 statt des letzten GPS-Werts. Gespeicherte Touren sind davon nicht betroffen.
- **Zoom auf die ganze Tour:** höchstens so nah, dass der Maßstab 100 m zeigt (`src/lib/mapFit.ts`).
- **Höhenmeter:** Höhe über ±5 Punkte gemittelt, gezählt wird erst ab 4 m Änderung (filtert GPS-Rauschen).
- **Steigung im Höhenprofil:** über ±40 m gemittelt, Farben ab 5 %, 10 %, 15 % und 20 % (Wunsch von Alex, 29.12.2026, vorher 8/12/18 wie bei Komoot). Dieselben Farben zeigt die Karte beim Planen (Überschrift „Höhenprofil“ antippen) und in der großen Ansicht einer Tour (`GradeLayer.tsx`). Die Ebene ist immer eingebaut und nur leer, sonst läge sie am iPhone über Gipfeln und Cursor.
- **Tempo in Farben (seit 00.00.141):** auf der Route und als Linie im Tempo-Diagramm, dort ohne Fläche darunter. Die Legende zeigt nur Stufen, die vorkommen. Tempo über 200 m gemittelt (`calmSpeeds`), vier Stufen je Tour zwischen dem langsamsten und dem schnellsten Zwanzigstel der Strecke, Grenzen auf ganze km/h und mindestens 1 km/h auseinander (`speedColors` in `geo.ts`). Die Stufe wechselt erst 10 % einer Stufenbreite hinter der Grenze. Farbstücke unter 200 m (bei langen Touren unter 1 % der Strecke) gehen in den ähnlicheren Nachbarn auf (`calmLevels`).
- **Vier Werte über Höhenprofil und Tempo:** kommen in der Kachel und in der großen Ansicht aus `src/lib/profileValues.ts`. Ohne Cursor gelten sie für die ganze Tour, beim Ziehen für die Stelle. Am Cursor steht deshalb nichts.
- **Gezoomter Bereich:** behält auf der Karte seine Farben, der Rest hat 30 % Deckkraft (`FADED` in `GradeLayer.tsx`).
- **Spur an Wege anpassen:** Nach dem Beenden geht die Spur an den Valhalla-Dienst der FOSSGIS (OpenStreetMap). Passen weniger als die Hälfte der Punkte, bleibt der Abschnitt wie aufgezeichnet. Eingefügte Wegpunkte bekommen eine Zeit, die zwischen den Nachbarpunkten interpoliert ist. Die Original-Spur bleibt gespeichert.

## Gleiche Strecken (Meine Strecken)

Code: `src/lib/sameRoute.ts` (Einteilung), `src/lib/routeCompare.ts` (Abweichungen und Zeitabstand), `src/lib/path.ts`.

- **Gleich** heißt: gleiche Sportart, Start und Ziel je höchstens 300 m entfernt, Distanz ± 10 %, 95 % der Punkte höchstens 50 m neben der anderen Linie, in beide Richtungen geprüft. Alle vier Werte sind unter „Gleiche Strecke“ einstellbar.
- **Richtung:** Hin und zurück sind getrennte Strecken. Bei Rundtouren entscheidet der Vergleich an neun Stellen. Geht es auf demselben Weg hin und zurück, gibt es keine Gegenrichtung.
- **Einteilung:** Jede Tour wird nur mit einem Vorbild je Strecke verglichen. Das verhindert Ketten (5 km passt zu 5,4 km, das zu 5,9 km …) und ist schnell: 600 Touren in etwa 0,4 s ohne JIT, vorher 31 s mit jedem Paar.
- **Vorbild** ist die Fahrt, deren Weg die anderen am ehesten folgen, nicht die neueste. Sonst wäre nach einem Umweg der übliche Weg die Abweichung.
- **Anderer Weg** auf der Karte: mehr als 30 m neben dem Vorbild und mindestens 100 m lang. Kürzeres ist meist GPS-Schwankung.
- **Vorsprung:** 400 Stellen der älteren Fahrt werden der nächstgelegenen Stelle der neueren zugeordnet, nur vorwärts und nahe der erwarteten Distanz. Verglichen wird die Bewegungszeit, am Ende steht deshalb genau der Unterschied der Bewegungszeiten.

## Persönliche Zeit beim Planen

Code: `src/lib/pace.ts` (Berechnung), `src/lib/planTime.ts` (Touren auswerten, Einstellung). Einstellung „Zeit beim Planen“: Durchschnitt, Persönlich (voreingestellt) oder Beides.

- **Eigenes Tempo:** Die letzten 30 Touren einer Sportart werden in Stücke von etwa 200 m zerlegt. Bis 4 % Steigung zählt ein Stück als eben, sonst als bergauf oder bergab. Daraus entstehen drei Werte: Tempo in der Ebene und zusätzliche Zeit je Höhenmeter bergauf und bergab. Gerechnet wird mit der Bewegungszeit, Pausen sind nicht enthalten.
- **Geplante Strecke:** wird genauso zerlegt, damit Tour und Planung zusammenpassen. Gerade Linien ohne Höhen rechnen mit dem Tempo in der Ebene.
- **Mindestmenge:** 5 km je Sportart. Fehlen ebene Stücke (unter 2 km) oder Höhenmeter (unter 100 m bergauf bzw. bergab), gilt dafür der Durchschnitt, angepasst daran, wie schnell man insgesamt ist.
- **Weggelassen:** Stücke mit unmöglichem Tempo oder Steigtempo, z. B. Seilbahn oder Autofahrt.
- **Durchschnitt:** DIN 33466 zu Fuß (4 km/h), beim Laufen dieselbe Zeit mal 4/9 (9 km/h), 15 km/h (Rennrad 25 km/h) plus 10 Minuten je 100 Hm auf dem Rad. In der Planung gespeichert ist immer der Durchschnitt, die persönliche Zeit wird beim Anzeigen berechnet und passt sich neuen Touren an.
- **Tempo in den Einstellungen:** zeigt die Werte der gewählten Auswahl. Beim Durchschnitt bergauf und bergab wird die mittlere Steigung der eigenen Touren eingesetzt (ohne Touren 10 %), damit beide Zeilen vergleichbar sind.
- **Beim Nachfahren** nutzt die Ankunftszeit die persönliche Zeit, wenn sie eingestellt ist.
- **Zwischenspeicher:** Tabelle `tour_pace`, je Tour. Ändern sich Distanz, Zeit, Höhenmeter oder Radfahren/zu Fuß, wird die Tour neu ausgewertet. Bei Änderungen an `tourSums` muss `PACE_VERSION` hochgezählt werden.

Geprüft an den GPX-Dateien vom Dezember 2026. Die Zeit jeder Tour wurde nur aus den jeweils anderen Touren berechnet (Bewegungszeit in Minuten):

| Tour | wirklich | Durchschnitt | persönlich |
|---|---|---|---|
| 05.12., 12,7 km, 326 Hm | 159 | 247 | 193 |
| 05.12., 13,8 km, 328 Hm (gleiche Tour, zweite Datei) | 152 | 259 | 209 |
| 12.12., 6,1 km, flach | 66 | 91 | 62 |
| 12.12., 5,5 km, flach (gleiche Tour, zweite Datei) | 71 | 99 | 66 |
| 18.12., 3,2 km, 34 Hm | 29 | 54 | 38 |
| 18.12., 3,3 km, 46 Hm (gleiche Tour, zweite Datei) | 29 | 59 | 40 |

Das sind nur drei verschiedene Touren. Die bergige war dabei die einzige mit Höhenmetern, bergauf und bergab galt dort also der angepasste Durchschnitt.

## Fahrten (Bus, Auto)

Code: `src/lib/rides.ts`, Sportart `fahrt` in `src/lib/db.ts`.

- **Zählt nirgends mit:** `listTours` und `listPeakVisits` liefern keine Fahrten. Wer sie braucht (Tourenliste, Sicherung, Abgleich), nimmt `listAllTours`.
- **Erkennen:** Frage nach dem Beenden, wenn mindestens 1 km aufgezeichnet wurde und 40 % der Strecke schneller als 25 km/h (zu Fuß) bzw. 45 km/h (Rad, ohne Abfahrten steiler als 2 %) waren.

## Doppelte Touren

Code: `src/lib/duplicates.ts`. Doppelt heißt: gleiche Gegend und mindestens die Hälfte der kürzeren Tour liegt in der Zeit der anderen. Gelöscht wird nur nach Auswahl und Rückfrage, Sammlungen, Sterne und Notiz gehen auf die behaltene Tour über. „Beide behalten“ wird gemerkt.

## Gipfel in deiner Nähe

Code: `src/app/gipfelkarte.tsx`, `src/lib/peakMap.ts`, `src/lib/peakPick.ts`.

- **Fehlt** ist jeder benannte Gipfel der eingebauten Liste, den noch keine Tour erreicht hat (näher als 50 m, alle Sportarten und Jahre).
- **Ausdünnen:** Unter Zoomstufe 13 steht je Feld von etwa 46 Bildschirmpunkten nur der höchste Gipfel. Die Felder hängen an der Erde, damit beim Verschieben keine Gipfel verschwinden. Die Zahlen und die Liste zählen trotzdem alle im sichtbaren Teil.
- **Sichtbarer Teil:** `visibleView` in `src/lib/peakList.ts` zieht ab, was Knöpfe und Fenster verdecken. Auf der Karte stehen die verdeckten Gipfel weiter.
- **Liste:** höchstens 60 Gipfel. Distanz ist Luftlinie vom Standort, ohne Standort von der Kartenmitte.
- **Tour dorthin:** `goTo` in `src/app/plan/[id].tsx`: Ein einzelner Gipfel wird das Ziel, der Weg beginnt am Standort. Ohne Standort oder mit „Anderer Start“ fragt das Fenster zuerst nach dem Start.
- **Zur Liste:** Nach der Wahl aus der Liste behält sie ihren Ausschnitt und ihre Stelle, bis die Auswahl mit dem X endet.
- **Mehrere Gipfel:** Erst mit dem Start wird die kürzeste Reihenfolge berechnet, in Luftlinie (bis 8 Gipfel alle Möglichkeiten, darüber angenähert). Der letzte Gipfel ist das Ziel.
- **Auswahl zurückgeben:** Die Karte öffnet sich immer aus einer Planung. Diese bleibt darunter offen, die Gipfel kommen über `handPeaks`/`takePeaks` zurück und werden dort eingefügt, wo der Umweg am kleinsten ist.
- **Zahl „Gipfel“ beim Planen:** Gezählt wird nur, was der Weg höchstens 50 m entfernt berührt. Führt kein Weg bis ganz hinauf, fehlt der Gipfel in der Zahl.

## Gipfel beim Aufzeichnen

Code: `findPeaks` in `src/lib/peaks.ts`, `onLocations` in `src/lib/recordingExtras.ts`, `src/components/PeakLayer.tsx`.

- **Gleiche Erkennung** wie bei der gespeicherten Tour (näher als 50 m, nur Punkte mit Genauigkeit bis 35 m), offline aus der eingebauten Liste.
- **Mitteilung** kommt aus dem Standort-Task, also auch bei gesperrtem iPhone, je Gipfel und Aufzeichnung nur einmal. Dazu eine Ansage mit Name und Höhe. Beides einzeln abschaltbar unter „Ansagen und Hinweise“; Karte und Liste zeigen ihn trotzdem.
- **Nach dem Anpassen an die Wege** kann die Spur weiter vom Gipfel weg liegen. Deshalb zählen beim Speichern auch die Original-Punkte, damit kein gemeldeter Gipfel wieder verschwindet.

## Ansagen und Hinweise

Code: `src/lib/announce.ts`, `src/lib/recordingExtras.ts`, `src/lib/guideNav.ts`, `src/components/RecordingSettings.tsx`.

- **Je Ereignis zwei Schalter** (Ansage, Display), gleicher Wortlaut. Die Mitteilung hat nur einen Ton, wenn nichts gesprochen wird.
- **Stillstand:** Die Mitteilung ist im Voraus geplant und kommt pünktlich. Eine Ansage lässt sich in iOS nicht planen, sie kommt erst mit dem nächsten Standort, also bei gesperrtem iPhone manchmal später. Deshalb zuerst aus.
- **Route, Abzweigung, Distanz:** Eine neue Mitteilung ersetzt die vorige, damit sie sich nicht sammeln.

## Ziel-Fenster und Standort beim Aufzeichnen

Code: `wayToStart` in `src/app/(tabs)/index.tsx`, `src/lib/home.ts`, `src/components/LocationSheet.tsx`.

- **Zurück zum Startpunkt** meint den Start der laufenden Aufzeichnung, erst ohne Aufzeichnung den Anfang der Vorlage. Distanz und Ankunft kommen vom Weg über BRouter, nach 8 Sekunden oder ohne Netz vom aufgezeichneten Rückweg („wie gekommen“).
- **Zuhause** liegt als Einstellung `homePlace` in der Datenbank, also auch in der Sicherung, und wird abgeglichen. Entfernen speichert einen leeren Text, damit es auf dem anderen Gerät ankommt.
- **Höhe unter „Mein Standort“:** Im Vordergrund liefert expo-location die Höhe über dem Meer, beim Aufzeichnen im Hintergrund die über dem Ellipsoid. Hier darf deshalb nichts abgezogen werden.

## Tour als Film

Code: `src/film/engine.ts` (Zeichnen und Video), `src/film/filmData.ts` (Inhalt), `src/app/film.tsx` (Seite).

- **Ein Code für iPhone und PC.** Der Film entsteht mit Browser-Technik (MapLibre GL JS, WebCodecs, mp4-muxer). Am PC läuft das direkt in der Seite, am iPhone in einem WebView. Dessen Seite baut `scripts/film-page.mjs` nach jedem `npm ci` als `src/film/page.ts`. Nach Änderungen an `engine.ts` oder `bridge.js` das Skript von Hand starten.
- **Bild:** 1080 × 1920 oder 1920 × 1080, 30 Bilder je Sekunde, MP4 mit H.264, höchstens 8 Mbit/s, ohne Ton. Lange Filme werden stärker komprimiert, damit sie unter 50 MB bleiben (Grenze im Teilen-Dialog von Chrome und Edge). Kann ein Browser kein H.264, entsteht VP9 mit einem Hinweis. Am iPhone ist iOS 16.4 nötig.
- **Bild für Bild:** Jedes Bild hängt nur vom Zeitpunkt ab. Beim Erstellen wartet der Film, bis die Karte vollständig geladen ist, deshalb ruckelt er nicht. Die Vorschau läuft in Echtzeit, dort können Kartenteile später erscheinen.
- **Linie:** wird nicht als Kartenebene, sondern selbst über das Kartenbild gezeichnet. Eine Kartenebene hinge ein paar Bilder hinterher. Die Umrechnung entspricht der von MapLibre (geprüft: Abweichung 0,000 Bildpunkte).
- **Ablauf:** 3,8 s Übersicht und Anflug, dann die Strecke mit gleichmäßigem Tempo, am Ende 5,2 s Schlussbild. Jedes Foto verlängert den Film um 2,6 s. Der Zoom ist so gewählt, dass die Spitze der Linie je Sekunde gut ein Fünftel der kurzen Bildseite zurücklegt.
- **Fotos** erscheinen dort, wo man zur Aufnahmezeit war. Am PC wählt man die Dateien selbst, die Zeit kommt aus den EXIF-Daten. Ohne passende Zeit kommt das Foto am Ziel.
- **Teilen und Speichern** (`src/film/deliver.ts`): Am iPhone öffnet „Teilen“ das Teilen-Menü (z. B. WhatsApp), „Speichern“ legt den Film in die Fotos-App. Am PC öffnet „Teilen“ den Dialog von Windows, dort steht WhatsApp nur, wenn die WhatsApp-App installiert ist. Kann der Browser nicht teilen, wird der Film heruntergeladen. „Speichern“ lädt ihn herunter.
- **Während einer Aufzeichnung** lässt sich kein Film erstellen, weil iOS die App bei zu viel Speicherverbrauch beenden könnte.

## Papierkorb

Code: `src/lib/trash.ts`, `src/app/papierkorb.tsx`.

- **30 Tage, je Gerät.** Gelöschte Touren und Planungen liegen als fertiger Datensatz (Punkte, Markierungen, Sammlungen) in einer eigenen Tabelle. Der Papierkorb selbst wird nicht abgeglichen.
- **Abgleich:** Löscht ein Gerät, landet die Tour auch auf dem anderen im Papierkorb. Wiederherstellen gilt als neue Änderung und holt sie auf beiden zurück.
- **Nicht dabei:** abgebrochene Aufzeichnungen, das Ziel beim Aufzeichnen und Zuschneiden.

## Planung und Tour verknüpfen

Code: `src/lib/planLink.ts`.

- **Passt** heißt: Tour nach dem Anlegen der Planung, gleiche Bewegungsart (zu Fuß oder Rad), 85 % der geplanten Linie höchstens 60 m neben der Tour und die Tour höchstens 1,5-mal so lang plus 1 km. Die Richtung ist egal.
- **Von Hand:** Spalte `plans.done`: leer = automatisch, 0 = offen, Zeitpunkt = gemacht. Wird abgeglichen.

## Rundtour vorschlagen

Code: `src/lib/roundTrip.ts`.

- **Runden:** drei Punkte auf einem Kreis durch den Start, in sechs Richtungen, höchstens drei Anfragen gleichzeitig. Passt die Länge nicht auf 10 %, wird der Kreis bis zu zweimal angepasst.
- **Stichwege:** Liegt ein Punkt abseits, geht der Weg hin und auf demselben Weg zurück. Dann rückt der Punkt an die Abzweigung, und die Route wird neu geholt.
- **Viele Gipfel:** Statt des Kreises geht es über Gipfel in einer Richtung, immer der nächste mit dem kleinsten Umweg, bis die Länge erreicht ist (höchstens acht).
- **Auswahl:** bis zu vier Runden, bewertet nach Länge, doppelt gegangenem Weg und Gipfeln. Test mit BRouter: 10 km gewünscht ergab 9,8 bis 11 km, 15 km mit Gipfeln 14,9 bis 16,9 km. Dauer je nach Auslastung des Dienstes 20 Sekunden bis gut eineinhalb Minuten, die erste gute Runde erscheint sofort.
- **Start:** wählbar (Punkt A, Markierung, Standort, Zuhause, Suche, Tippen auf die Karte). Die Vorschläge bleiben bis zum Speichern oder Verlassen, auch wenn die Route von Hand geändert wurde. Eine Runde aus der laufenden Suche ersetzt keine Änderung von Hand.

## Aufklappbare Fenster und Hinweise

- **Strich statt Pfeil:** `SheetHandle` und `useSwipe` (`src/components/SheetHandle.tsx`). Antippen und Wischen machen überall dasselbe, einen Pfeil gibt es nicht.
- **Hinweise über Karten:** immer `src/components/MapHint.tsx` (mittig, rund). Gelb heißt: Tippe jetzt auf die Karte.
- **Rundungen:** Eingabe- und Auswahlfelder haben `radius.l` wie das Suchfeld.

## Satellit mit Ortsnamen

Code: `src/theme/map.ts`. Die Namen kommen als Vektorkacheln von OpenFreeMap und liegen über den Luftbildern von Esri. Die kleinen Vorschaubilder (`thumbStyle`) bleiben ohne Namen.

## Kartenansicht der Touren und Gipfel-Knopf

Code: `src/lib/startGroups.ts`, `src/components/ToursOverview.tsx`, `src/lib/peakSwitch.ts`.

- **Zahlen und Symbole:** Startpunkte werden je Zoomstufe selbst zusammengefasst, damit bekannt ist, ab wann sich eine Zahl teilt. Ein Tipp zoomt genau dorthin. Starts im Umkreis von 100 m gelten als derselbe Startplatz: Die Zahl bekommt ein kleines Karten-Symbol, und das Fenster zeigt die Touren zum Durchwischen, neueste zuerst.
- **Auswahl:** Mit gewählter Tour stehen nur sie und ihr Sport-Symbol auf der Karte, bis das X oder ein Tipp auf die freie Karte sie aufhebt.
- **Heatmap:** Ausschnitt und Zoom bleiben beim Umschalten und beim Wechsel zur Liste, solange die App läuft. Neu eingepasst wird nur beim ersten Öffnen, bei geänderten Filtern und über „Ganze Tour“.
- **Gipfel-Knopf:** drei Stufen (aus, ein, mit Name und Höhe), je Karte in den Einstellungen der Datenbank gemerkt. „Aus“ blendet auch erreichte Gipfel aus. Nur auf der Gipfelkarte fehlt „aus“.
- **Ereignisse am iPhone:** `e.nativeEvent` ist dort leer, sobald die Ereignis-Funktion fertig ist. Werte zuerst auslesen, nie erst in `setX((prev) => … e.nativeEvent …)`. Sonst schließt sich die App, am PC fällt es nicht auf (Ort-Filter und Offline-Karten in 00.00.137).
- **Karte folgt dem Standort:** `trackUserLocation` schaltet sich durch `fitBounds` nicht ab, die nächste Standortmeldung zieht die Karte zurück (Offline-Karten bis 00.00.141). Nur setzen, wenn die Karte wirklich folgen soll, und vor `fitBounds` abschalten wie beim Aufzeichnen.
- **Offline-Karten** (`src/lib/offline.ts`): Verglichen werden nur die Rechtecke, eine Route gilt als offline, wenn sie ganz in einer Region liegt. MapLibre legt gleiche Kacheln nur einmal ab, zählt sie aber bei jeder Region mit, ebenso rund 6 MB Schriften. Die geschätzten MB beruhen auf gemessenen Kacheln im Allgäu. Die Frage beim Löschen nennt immer, welche offenen Planungen ganz oder teilweise in der Region liegen, sonst „Keine offene Planung braucht diese Region“. Die Wolke in der Liste „Planen“ zählt nur fertig geladene Regionen.
- **Wegpunkt auf einem Gipfel:** höchstens 35 m daneben. Er bekommt das Berg-Symbol, die übrigen Punkte werden ohne Lücke gezählt.
