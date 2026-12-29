import { type CameraRef, GeoJSONSource, Layer, Marker as MapMarker, OfflineManager, UserLocation } from '@maplibre/maplibre-react-native';
import { usePreventRemove } from '@react-navigation/native';
import { router, Stack, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import { ArrowLeft, ArrowLeftRight, CalendarCheck, CalendarX, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CloudDownload, Copy, Ellipsis, Eye, EyeOff, House, List, Redo2, Route as RouteIcon, Expand, LocateFixed, Map as MapIcon, MapPin, Mountain, Navigation, Pencil, Plus, Repeat, Save, Search, Share2, Star, Trash, Undo2, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppMap } from '@/components/AppMap';
import { MapCamera } from '@/components/MapCamera';
import { MapHint } from '@/components/MapHint';
import { MapRoundButton, MapTypeButton, PeakButton } from '@/components/MapTypeButton';
import { GradeLegend } from '@/components/GradeLegend';
import { Chip } from '@/components/Chip';
import { WayBar } from '@/components/WayBar';
import { ProfileChart, useFadingCursor } from '@/components/ProfileChart';
import { type PeakArea, peakArea, PeakLayer, PeakPin } from '@/components/PeakLayer';
import { type RoundStart, RoundTripSheet } from '@/components/RoundTripSheet';
import { DoneMark } from '@/components/TourRow';
import { SportPicker } from '@/components/SportPicker';
import { Button, RoundButton, ValueGrid } from '@/components/ui';
import { ZOOM_COLOR, ZoomFoot } from '@/components/ZoomFoot';
import { deletePlan, getLastSport, getPlan, getSetting, getSport, listTours, renamePlan, sportWord, savePlan, setPlanDone, setPlanRating, setSetting, speedKindOf, tourSports } from '@/lib/db';
import { dateLong, duration, km, kmh, meters, kmExact } from '@/lib/format';
import { climbText, gradeAt, gradeColors, haversine, type ProfilePoint } from '@/lib/geo';
import { sharePlanGpx } from '@/lib/importExport';
import { getHome, homePlace } from '@/lib/home';
import { type Peak, peaksInBounds } from '@/lib/peaks';
import { setPlannedPeaks, shortestOrder, takePeaks } from '@/lib/peakPick';
import { usePeakSwitch } from '@/lib/peakSwitch';
import { peaksOnLine } from '@/lib/planPeaks';
import { type RoundTrip, sameTrip, suggestRoundTrips } from '@/lib/roundTrip';
import { doneAt, linkPlans } from '@/lib/planLink';
import type { Place } from '@/lib/placeSearch';
import { otherWayBack, sharedPart } from '@/lib/returnWay';
import { brouterProfile, draftRoute, knownRoute, lengthOf, type LngLat, mixedRoute, rememberShapes, type RouteDraft, type RouteResult, routeFromLine, type RoutePoint, type WayMix } from '@/lib/routing';
import { boxOf, fitBox } from '@/lib/mapFit';
import { FLOAT_GAP, floatPanel, MAP_BUTTON, mapTop, POINT, radius, shadow, SIDE_WIDTH, useColors } from '@/theme/colors';
import { MAP_TYPES, useMapType } from '@/theme/map';
import { BottomSheet } from '@/components/BottomSheet';
import { OptionSheet } from '@/components/OptionSheet';
import { PlaceSheet } from '@/components/PlaceSheet';
import { SheetHandle, useSwipe } from '@/components/SheetHandle';
import { PlanSection, PlanSheet } from '@/components/PlanSheet';
import { NameDialog } from '@/components/NameDialog';
import { getDefault } from '@/lib/defaults';
import { planAverage, planTime } from '@/lib/planTime';
import { IS_WEB, NO_LOCATION, SCROLLBAR, usePcLayout } from '@/lib/platform';
import { currentPosition, startCenter } from '@/lib/position';
import { useAppActive } from '@/lib/useAppActive';
import { useZoomFit } from '@/lib/useZoomFit';

const FALLBACK: LngLat = [10.3, 47.55];

const NO_WAY = 'Kein Weg gefunden. Gerade Linien werden gezeigt.';
type PinMode = 'start' | 'ende' | 'zwischen';
/** Höhe des Fensters beim Start und für einen neuen Punkt, bis sie gemessen ist */
const PANEL_HEIGHT = 295;
/** So weit (m) darf der Weg vor der getippten Stelle enden, ohne dass das Fenster darauf hinweist */
const MISSED = 40;

type Pin = { p: LngLat; at: number | null; title: string; follow: boolean; me: LngLat | null | undefined; show: boolean };

/** Meter pro Bildschirmpunkt bei dieser Zoomstufe (MapLibre: 512er-Kacheln) */
const metersPerPx = (lat: number, zoom: number) => (78271.517 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;

/** Abstand in Metern (flache Näherung) */
function flatDist(a: LngLat | RoutePoint, b: LngLat | RoutePoint) {
  const k = Math.cos((a[1] * Math.PI) / 180) * 111_320;
  return Math.hypot((a[0] - b[0]) * k, (a[1] - b[1]) * 110_574);
}

/** Abstand Punkt–Strecke in Metern */
function segDist(p: LngLat, a: RoutePoint, b: RoutePoint) {
  const k = Math.cos((p[1] * Math.PI) / 180) * 111_320;
  const ax = (a[0] - p[0]) * k, ay = (a[1] - p[1]) * 110_574;
  const bx = (b[0] - p[0]) * k, by = (b[1] - p[1]) * 110_574;
  const dx = bx - ax, dy = by - ay;
  const len = dx * dx + dy * dy;
  const u = len > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
  return Math.hypot(ax + u * dx, ay + u * dy);
}

/**
 * Schlüssel eines Abschnitts (Abschnitt i führt von Punkt i-1 zu Punkt i): die Koordinaten von Punkt i.
 * Das Ziel einer Rundtour liegt auf dem Start und bekommt deshalb einen eigenen Schlüssel.
 */
function segKey(points: LngLat[], i: number) {
  const p = points[i];
  if (i > 1 && i === points.length - 1 && flatDist(points[0], p) < 30) return 'ziel';
  return `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
}

/** Gespeicherte Wegpunkte lesen: [lon, lat, 1] = Abschnitt bis zu diesem Punkt als gerade Linie */
function readWaypoints(json: string | undefined, routed: boolean): { points: LngLat[]; straight: Set<string> } {
  if (!json) return { points: [], straight: new Set() };
  const raw = JSON.parse(json) as number[][];
  const points = raw.map((q) => [q[0], q[1]] as LngLat);
  const flagged = raw.some((q) => q.length > 2);
  const straight = new Set<string>();
  for (let i = 1; i < raw.length; i++) if (flagged ? raw[i][2] === 1 : !routed) straight.add(segKey(points, i));
  return { points, straight };
}

const pointKey = (p: LngLat) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;

/** Rundtour: Das Ziel liegt auf dem Start */
const isLoop = (points: LngLat[]) => points.length > 2 && flatDist(points[0], points[points.length - 1]) < 30;

/** Stelle in der Punkteliste, an der ein neuer Punkt den kleinsten Umweg macht */
function cheapestInsert(points: LngLat[], p: LngLat): number {
  let best = points.length - 1;
  let bestCost = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const cost = flatDist(points[i], p) + flatDist(p, points[i + 1]) - flatDist(points[i], points[i + 1]);
    if (cost < bestCost) {
      bestCost = cost;
      best = i + 1;
    }
  }
  return best;
}

/**
 * Punkteliste mit der roten Markierung und das neue Stück Weg dazu (für die Vorschau).
 * open: Es gibt noch kein Ziel, der letzte Punkt ist ein Zwischenstopp. Dann hängt auch der nächste Zwischenstopp hinten an.
 */
function withPin(points: LngLat[], { p, at, me }: Pin, mode: PinMode, open: boolean): { next: LngLat[]; part: LngLat[]; pos: number } {
  if (points.length < 2) {
    const start = mode === 'start' ? null : (points[0] ?? (me && flatDist(me, p) > 30 ? me : null));
    return start ? { next: [start, p], part: [start, p], pos: 1 } : { next: [p], part: [], pos: 0 };
  }
  if (mode === 'zwischen' && (at != null || !open)) {
    const pos = at ?? cheapestInsert(points, p);
    return { next: [...points.slice(0, pos), p, ...points.slice(pos)], part: [points[pos - 1], p, points[pos]], pos };
  }
  // Rundtour: „Ans Ende“ heißt vor das Ziel (das auf dem Start liegt). Gezeigt wird nur der Weg bis zum neuen Punkt.
  const pos = isLoop(points) ? points.length - 1 : points.length;
  return { next: [...points.slice(0, pos), p, ...points.slice(pos)], part: [points[pos - 1], p], pos };
}

/** Zuletzt gesuchte Orte (höchstens 6) */
function recentPlaces(): Place[] {
  try {
    const v = JSON.parse(getSetting('planRecentPlaces') ?? '[]');
    return Array.isArray(v) ? (v as Place[]).slice(0, 6) : [];
  } catch {
    return [];
  }
}

/** Tour planen: Punkte auf die Karte tippen, die App sucht den Weg dazwischen */
export default function PlanEditor() {
  const pc = usePcLayout();
  const win = useWindowDimensions();
  // Höhe des unteren Fensters (Planung oder rote Markierung), die Kartenknöpfe stehen darüber
  const [panelH, setPanelH] = useState(PANEL_HEIGHT);
  const [pinH, setPinH] = useState(PANEL_HEIGHT);
  const appActive = useAppActive();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { mapStyle } = useMapType('planen');
  const { id, from, ziel, zielName, gipfel, rundtour } = useLocalSearchParams<{ id: string; from?: string; ziel?: string; zielName?: string; gipfel?: string; rundtour?: string }>();
  // aus dem Aufzeichnen-Bildschirm geöffnet („Route anpassen“): Speichern führt zurück
  const fromRecording = from === 'aufzeichnen';
  const existing = useMemo(() => (id && id !== 'neu' ? getPlan(Number(id)) : null), [id]);
  const sports = useMemo(tourSports, []);
  const [planId, setPlanId] = useState<number | null>(existing?.id ?? null);
  const [name, setName] = useState(existing?.name ?? '');
  const [sport, setSport] = useState<string>(() => {
    if (existing) return existing.sport;
    const pref = getDefault('planSport');
    const id = pref === 'zuletzt' ? getLastSport() : pref;
    return sports.find((x) => x.id === id)?.id ?? sports[0]?.id ?? 'wandern';
  });
  const initial = useMemo(() => readWaypoints(existing?.waypoints, existing?.routed === 1), [existing]);
  const [points, setPoints] = useState<LngLat[]>(initial.points);
  // Abschnitte als gerade Linie (Schlüssel siehe segKey). „Wegen folgen“ gilt für neue Abschnitte.
  const [straightKeys, setStraightKeys] = useState<Set<string>>(initial.straight);
  const straightRef = useRef(straightKeys);
  straightRef.current = straightKeys;
  const [follow, setFollow] = useState(existing ? existing.routed === 1 : getDefault('planFollow') !== 'aus');
  // Getippte Stelle: erst eine Markierung, Wegpunkt wird sie erst mit „Hinzufügen“
  // me: Standort, undefined = wird noch bestimmt, null = nicht verfügbar. show: Weg dorthin ganz zeigen (nach einer Suche)
  const [pin, setPin] = useState<Pin | null>(null);
  const [pinMode, setPinMode] = useState<PinMode>('ende');
  const pinRef = useRef(pin);
  pinRef.current = pin;
  // Selbst gewählt? Sonst wechselt die Vorauswahl von „Start“ auf „Zwischenstopp“, sobald der Standort da ist
  const modeChosen = useRef(false);
  // Als Zwischenstopp gesetzte Punkte (pointKey): Steht einer am Ende, fehlt das Ziel noch
  const [stops, setStops] = useState<ReadonlySet<string>>(new Set());
  // Vorgegebenes Ziel, z. B. aus „Gipfel in deiner Nähe“ (ziel=lon,lat). Der Start ist der Standort oder wird danach gewählt.
  // Mehrere Gipfel (gipfel=lon,lat;lon,lat): Erst mit dem Start steht die kürzeste Reihenfolge fest.
  const [goal, setGoal] = useState<{ p: LngLat; title: string; peaks?: Peak[] } | null>(() => {
    const peaks = (id === 'neu' && gipfel ? gipfel.split(';') : []).map((x) => peakAt(x.split(',').map(Number) as LngLat)).filter((x): x is Peak => !!x);
    if (peaks.length) return peaksGoal(peaks);
    const [lon, lat] = (ziel ?? '').split(',').map(Number);
    return id === 'neu' && lon && lat ? { p: [lon, lat], title: zielName || 'Ziel' } : null;
  });
  // Weg zur roten Markierung, schon bevor sie Teil der Tour ist
  const [preview, setPreview] = useState<(RouteResult & { failed: boolean }) | null>(null);
  // Zuletzt bestimmter Standort, damit die Markierung nicht jedes Mal darauf wartet
  const lastMe = useRef<LngLat | null | undefined>(undefined);
  const [recent, setRecent] = useState<Place[]>(recentPlaces);
  const [route, setRoute] = useState<RouteResult | null>(null);
  // Solange die Route gesucht wird: was sich schon zeichnen lässt
  const [draft, setDraft] = useState<RouteDraft | null>(null);
  // Aktionen, die gerade auf den Standort oder den Karten-Download warten
  const [waits, setWaits] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [center, setCenter] = useState<LngLat | null>(null);
  const [rating, setRating] = useState<number | null>(existing?.rating ?? null);
  // Punkt, der gerade verschoben wird (nächstes Tippen auf die Karte setzt ihn neu)
  const [moving, setMoving] = useState<number | null>(null);
  // Stelle im Höhenprofil, die auf der Karte markiert wird
  const [cursor, setCursor, releaseCursor] = useFadingCursor<number>();
  // Höhenprofil auf der Karte: Die Route trägt die Steigungsfarben, unten steht nur das Profil
  const [steep, setSteep] = useState(false);
  // Gezoomter Bereich im Höhenprofil (Meter von–bis), auf der Karte lila
  const [range, setRange] = useState<[number, number] | null>(null);
  // Vorhandene Planung: gespeicherte Linie zeigen, erst nach einer Änderung neu berechnen
  const keepStored = useRef(!!existing);
  // Rückgängig / Wiederholen: frühere und rückgängig gemachte Stände der Punkteliste
  const undoStack = useRef<LngLat[][]>([]);
  const redoStack = useRef<LngLat[][]>([]);
  // Mit „Zurück“ entfernte rote Markierung, „Vorwärts“ holt sie wieder
  const redoPin = useRef<{ pin: Pin; mode: PinMode } | null>(null);
  // Hinweis nach „Rundtour“, wenn es auf demselben Weg zurückgeht. other: anderer Rückweg, null = keiner gefunden
  const [back, setBack] = useState<{ points: LngLat[]; text: string; other?: { via: LngLat; extra: number } | null } | null>(null);
  const checkBack = useRef(false);
  const pointsRef = useRef(points);
  pointsRef.current = points;
  const [, setHist] = useState(0);
  // Hinweis, solange die vorgeschlagene Reihenfolge der Gipfel gilt
  const [ordered, setOrdered] = useState<LngLat[] | null>(null);
  const [menu, setMenu] = useState(false);
  const [rateOpen, setRateOpen] = useState(false);
  const [roundOpen, setRoundOpen] = useState(rundtour === '1');
  // Vorgeschlagene Rundtouren: part = wie weit die Suche ist, danach trips und die gezeigte Stelle
  const [rounds, setRounds] = useState<{ part: number; trips: RoundTrip[]; at: number; /** Fehler statt Vorschlägen */ text?: string; /** eingeklappt zu einem kleinen Knopf */ folded?: boolean } | null>(null);
  // Gewählter Start für den Vorschlag und das Antippen auf der Karte dafür
  const [roundFrom, setRoundFrom] = useState('');
  const [roundPlace, setRoundPlace] = useState<{ name: string; p: LngLat } | null>(null);
  const [roundSearch, setRoundSearch] = useState(false);
  const [roundTap, setRoundTap] = useState(false);
  const roundCtrl = useRef<AbortController | null>(null);
  useEffect(() => () => roundCtrl.current?.abort(), []);
  const [listOpen, setListOpen] = useState(false);
  // Höhenprofil und Details: am Handy zugeklappt, auf und zu über den Strich oben am Fenster. Am PC stehen sie immer da.
  const [profileOpen, setProfileOpen] = useState(false);
  const [showMine, setShowMine] = useState(getSetting('planShowMine') === '1');
  const [nameDialog, setNameDialog] = useState<null | { title: string; preset: string; onDone: (n: string) => void }>(null);
  const cameraRef = useRef<CameraRef>(null);
  const mapSize = { width: win.width, height: win.height };
  const top = mapTop(insets.top);
  const fit = { top: top + MAP_BUTTON + (rounds && !rounds.folded ? 136 : 24), bottom: FLOAT_GAP + (pc ? 0 : Math.max(panelH, pinH)) + 30, left: 50, right: 70 };
  const loop = isLoop(points);
  const noGoal = points.length > 1 && !loop && stops.has(pointKey(points[points.length - 1]));
  // Sichtbarer Ausschnitt, für die Suche nach nahen Treffern
  const [view, setView] = useState<{ center: LngLat; zoom: number } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  // Tippen auf einen Wegpunkt soll keinen neuen Punkt setzen: kurz warten, ob ein Wegpunkt getroffen wurde
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markerHit = useRef(0);

  // Startansicht: vorhandene Planung, sonst aktueller Standort, sonst Start der letzten Tour
  useEffect(() => {
    if (existing) return;
    if (goal?.peaks) {
      setCenter(goal.p);
      locateMe();
      return;
    }
    if (goal) {
      setCenter(goal.p);
      openPin(goal.p, null, goal.title, true);
      return;
    }
    startCenter(locateMe()).then(setCenter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing]);

  // Ziel vorgegeben, aber noch kein Start: Das Fenster unten fragt danach
  const needStart = !!goal && !pin && points.length === 0;
  useEffect(() => {
    if (goal && pin?.p === goal.p && pin.me === null && points.length === 0) setPin(null);
  }, [goal, pin, points.length]);

  // Nach der Wahl des Starts den ganzen Weg zeigen, sobald er gefunden ist
  const fitNext = useRef(false);

  /** Start zum vorgegebenen Ziel setzen und beides zeigen */
  function setStart(p: LngLat) {
    if (!goal) return;
    const next: LngLat[] = [p, ...(goal.peaks ? shortestOrder(p, goal.peaks).map((x): LngLat => [x.lon, x.lat]) : [goal.p])];
    change(() => next);
    if (next.length > 2) setOrdered(next);
    fitNext.current = true;
    const box = boxOf(next);
    if (box) cameraRef.current?.fitBounds(fitBox(box, mapSize, fit), { padding: fit, duration: 700 });
  }

  const sp = getSport(sport);
  const kind = brouterProfile(sp?.icon, sp?.name);

  const times = useMemo(() => (route ? planTime(route.line, sport, route.duration) : null), [route, sport]);

  // Gipfel an der Tour stehen immer mit Berg-Symbol da, die übrigen im Ausschnitt schaltet der Berg-Knopf
  const peakSwitch = usePeakSwitch('planen');
  const [area, setArea] = useState<PeakArea | null>(null);
  const routePeaks = useMemo(() => (route ? peaksOnLine(route.line) : []), [route]);

  // Zuhause als schneller Vorschlag, beim Öffnen der Suche frisch gelesen
  const home = useMemo(() => (searchOpen || roundOpen ? getHome() : null), [searchOpen, roundOpen]);

  /** Gipfel, die schon als Wegpunkt oder Ziel in der Planung sind */
  const planned = () => (goal?.peaks && !points.length ? goal.peaks : pointPeaks.filter((x): x is Peak => !!x));

  /**
   * Auswahl der Gipfelkarte in die offene Planung übernehmen: Abgewählte fallen heraus,
   * neue kommen an die Stelle mit dem kleinsten Umweg. Ein „Zurück“ macht alles zusammen rückgängig.
   */
  function applyPeaks(peaks: Peak[]) {
    const gone = new Set(planned().filter((x) => !peaks.some((p) => p.id === x.id)).map((x) => x.id));
    if (goal?.peaks && !points.length) {
      if (!peaks.length) setGoal(null);
      else setGoal(peaksGoal(peaks));
      return;
    }
    let now = pointsRef.current;
    if (gone.size) {
      now = points.filter((_, i) => !gone.has(pointPeaks[i]?.id ?? NaN));
      // Lag der Start einer Rundtour auf einem abgewählten Gipfel, schließt sich die Runde am neuen Start
      if (loop && now.length > 1 && !isLoop(now) && gone.has(pointPeaks[0]?.id ?? NaN)) now = [...now, now[0]];
      // Von einer Rundtour bleibt nur der Start übrig
      else if (loop && now.length === 2 && flatDist(now[0], now[1]) < 30) now = [now[0]];
    }
    addPeaks(peaks, now);
  }

  function addPeaks(peaks: Peak[], now: LngLat[]) {
    const fresh = peaks.filter((x) => !now.some((q) => flatDist(q, [x.lon, x.lat]) < 30));
    if (!fresh.length) {
      if (now !== pointsRef.current) change(() => now);
      return;
    }
    if (!now.length) {
      if (pointsRef.current.length) change(() => now);
      setPin(null);
      setPreview(null);
      setGoal(peaksGoal(fresh));
      const box = boxOf(fresh.map((x): LngLat => [x.lon, x.lat]));
      if (box) cameraRef.current?.fitBounds(fitBox(box, mapSize, fit), { padding: fit, duration: 700 });
      return;
    }
    let next: LngLat[] = now;
    if (now.length === 1 || noGoal) {
      // Noch kein Ziel: hinten weiter
      next = [...now, ...shortestOrder(now[now.length - 1], fresh).map((x): LngLat => [x.lon, x.lat])];
      if (noGoal) setStops(new Set([...stops, ...next.slice(now.length).map(pointKey)]));
    } else {
      const left = fresh.map((x): LngLat => [x.lon, x.lat]);
      while (left.length) {
        const cost = left.map((p) => {
          const i = cheapestInsert(next, p);
          return { p, i, extra: flatDist(next[i - 1], p) + flatDist(p, next[i]) - flatDist(next[i - 1], next[i]) };
        });
        const { p, i } = cost.reduce((a, b) => (b.extra < a.extra ? b : a));
        next = [...next.slice(0, i), p, ...next.slice(i)];
        left.splice(left.indexOf(p), 1);
      }
    }
    fitNext.current = true;
    change(() => next);
    if (next.length > 2) setOrdered(next);
  }
  const applyPeaksNow = useRef(applyPeaks);
  applyPeaksNow.current = applyPeaks;
  useFocusEffect(useCallback(() => {
    const peaks = takePeaks();
    if (peaks) applyPeaksNow.current(peaks);
  }, []));

  /** Zur Gipfelkarte, die Planung bleibt darunter offen */
  const choosePeaks = () => {
    setPlannedPeaks(planned(), routePeaks.map((x) => x.id));
    router.push({ pathname: '/gipfelkarte', params: { planung: '1', ...(view && { mitte: [...view.center, Math.min(view.zoom, 12)].join(',') }) } });
  };

  /** Suchtreffer gewählt: Karte dorthin und gleich die rote Markierung setzen */
  function pick(p: Place, remember = true) {
    setSearchOpen(false);
    if (needStart) setStart([p.lon, p.lat]);
    else openPin([p.lon, p.lat], null, p.name, true);
    if (remember) {
      const next = [p, ...recent.filter((x) => x.key !== p.key)].slice(0, 6);
      setRecent(next);
      setSetting('planRecentPlaces', JSON.stringify(next));
    }
    if (needStart) return;
    if (p.bbox && (p.bbox[2] - p.bbox[0] > 0.01 || p.bbox[3] - p.bbox[1] > 0.01)) {
      cameraRef.current?.fitBounds(fitBox(p.bbox, mapSize, fit), { padding: fit, duration: 800 });
    } else {
      cameraRef.current?.flyTo({ center: [p.lon, p.lat], zoom: p.peak ? 14 : 15, duration: 800 });
    }
  }

  /** Vorauswahl für einen neuen Punkt: Der erste ist immer der Start, danach Zwischenstopp, solange die Tour noch kein Ziel hat */
  function presetMode(p: LngLat, at: number | null): PinMode {
    if (goal?.p === p) return 'ende';
    if (points.length === 0) return 'start';
    return at != null || points.length === 1 || noGoal ? 'zwischen' : 'ende';
  }

  // Zurück, Vorwärts, Rundtour oder Umkehren bei offener Markierung: Stelle und Auswahl passen dann nicht mehr
  useEffect(() => {
    if (!pin) return;
    if (pin.at != null) setPin({ ...pin, at: null });
    if (!modeChosen.current || (pinMode === 'start') === points.length > 0) setPinMode(presetMode(pin.p, null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points]);

  /** Markierung an der getippten Stelle zeigen (noch kein Wegpunkt) */
  function openPin(p: LngLat, at: number | null, title = 'Wegpunkt', show = false) {
    setPreview(null);
    redoPin.current = null;
    const me = lastMe.current;
    modeChosen.current = false;
    setPinMode(presetMode(p, at));
    setPin({ p, at, title, follow, me, show });
    // Entfernung vom Standort, wie bei Komoot
    locateMe().then((now) => {
      if (!now) return;
      setPin((x) => (x && x.p === p ? { ...x, me: now } : x));
    });
  }

  function closePin() {
    setGoal(null);
    setPin(null);
    setPreview(null);
  }

  /** Ladeanzeige zeigen, solange etwas läuft, auf das man wartet */
  async function waiting<T>(job: Promise<T>): Promise<T> {
    setWaits((n) => n + 1);
    try {
      return await job;
    } finally {
      setWaits((n) => n - 1);
    }
  }

  async function locateMe() {
    // Kein Standort (abgelehnt oder das Gerät antwortet nicht, z. B. bei offener Standortfrage): ohne ihn weiter
    const none = () => {
      if (lastMe.current !== undefined) return;
      lastMe.current = null;
      setPin((x) => (x && x.me === undefined ? { ...x, me: null } : x));
    };
    const wait = setTimeout(none, 6000);
    const me = await currentPosition();
    clearTimeout(wait);
    if (me) lastMe.current = me;
    else none();
    return me;
  }

  /** Markierung als Wegpunkt übernehmen */
  function addPin() {
    if (!pin) return;
    change(() => withPin(points, pin, pinMode, noGoal).next, !pin.follow);
    const next = new Set(stops);
    if (pinMode === 'zwischen') next.add(pointKey(pin.p));
    else next.delete(pointKey(pin.p));
    setStops(next);
    setPin(null);
    setPreview(null);
  }

  // Weg zur roten Markierung suchen, sobald sie gesetzt ist (wie bei Komoot)
  useEffect(() => {
    if (!pin) return;
    const { part } = withPin(points, pin, pinMode, noGoal);
    if (part.length < 2) return setPreview(null);
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await mixedRoute(part, part.map(() => !pin.follow), kind.profile, kind.kind, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setPreview(r);
        const box = pin.show && boxOf(r.line);
        if (box) cameraRef.current?.fitBounds(fitBox(box, mapSize, fit), { padding: fit, duration: 700 });
      } catch {
        // abgebrochen, weil die Markierung schon woanders steht
      }
    }, 150);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin?.p, pin?.at, pin?.me?.[0], pin?.me?.[1], pin?.follow, pinMode, points, noGoal, kind.profile, kind.kind]);

  /** Aktuellen Standort als Start (A) setzen; vorhandene Punkte bleiben dahinter */
  async function startHere() {
    const pos = await waiting(locateMe());
    if (!pos) return Alert.alert('Standort nicht verfügbar', NO_LOCATION);
    if (needStart) return setStart(pos);
    change((list) => [pos, ...list]);
    if (points.length === 0) cameraRef.current?.flyTo({ center: pos, zoom: Math.max(view?.zoom ?? 14, 14), duration: 600 });
  }

  async function locate() {
    const pos = await waiting(locateMe());
    if (pos) cameraRef.current?.flyTo({ center: pos, zoom: Math.max(view?.zoom ?? 13, 13), duration: 600 });
    else Alert.alert('Standort nicht verfügbar', NO_LOCATION);
  }

  // Route neu berechnen, sobald sich Punkte, Sportart oder „Wegen folgen“ ändern
  useEffect(() => {
    const straight = points.map((_, i) => i > 0 && straightKeys.has(segKey(points, i)));
    if (keepStored.current && existing) {
      keepStored.current = false;
      const line = JSON.parse(existing.line) as RoutePoint[];
      const r = routeFromLine(line, kind.kind);
      if (existing.routed === 1 && !straight.some(Boolean)) rememberShapes(points, line, kind.profile, kind.kind);
      setRoute({ ...r, distance: existing.distance, ascent: existing.ascent, descent: existing.descent, duration: planAverage(existing), routed: existing.routed === 1 });
      return;
    }
    setCursor(null);
    setError(null);
    const show = (r: RouteResult | null) => {
      setRoute(r);
      setDraft(null);
      const box = r && fitNext.current && boxOf(r.line);
      if (box) cameraRef.current?.fitBounds(fitBox(box, mapSize, fit), { padding: fit, duration: 700 });
      if (r) fitNext.current = false;
    };
    if (points.length < 2) return show(null);
    // Alles schon bekannt, z. B. nach „Zurück“ oder dem Übernehmen der Markierung: ohne Anfrage
    const known = knownRoute(points, straight, kind.profile, kind.kind);
    if (known) return show(known);
    setDraft(draftRoute(points, straight, kind.profile, kind.kind));
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await mixedRoute(points, straight, kind.profile, kind.kind, ctrl.signal);
        if (ctrl.signal.aborted) return;
        show(r);
        setError(r.failed ? NO_WAY : null);
      } catch {
        // abgebrochen, weil sich die Punkte schon wieder geändert haben
      }
    }, 200);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, straightKeys, kind.profile, kind.kind]);

  // Nach „Rundtour“: Geht es auf demselben Weg zurück? Dann sagen und nach einem anderen Rückweg suchen
  useEffect(() => {
    if (!checkBack.current || !route || draft) return;
    checkBack.current = false;
    const n = points.length;
    if (!isLoop(points) || straightKeys.has(segKey(points, n - 1))) return;
    const straight = points.map((_, i) => i > 0 && straightKeys.has(segKey(points, i)));
    const out = draftRoute(points.slice(0, -1), straight.slice(0, -1), kind.profile, kind.kind).parts.flatMap((p) => p.line);
    const home = draftRoute(points.slice(-2), [false, false], kind.profile, kind.kind).parts[0]?.line;
    if (!home) return;
    const shared = sharedPart(home, out);
    if (shared < 0.6) return;
    setBack({ points, text: `Rundtour: ${kmExact(route.distance)}, zurück ${shared > 0.9 ? 'auf demselben Weg' : 'meist auf demselben Weg'}` });
    backCtrl.current?.abort();
    const ctrl = new AbortController();
    backCtrl.current = ctrl;
    otherWayBack(points[n - 2], points[n - 1], out, lengthOf(home), kind.profile, kind.kind, ctrl.signal).then((other) => {
      if (!ctrl.signal.aborted) setBack((b) => (b?.points === points ? { ...b, other } : b));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, draft]);

  // Der Hinweis gilt nur für diese Punkte. Ohne anderen Rückweg verschwindet er nach ein paar Sekunden.
  const backCtrl = useRef<AbortController | null>(null);
  useEffect(() => {
    if (back && back.points !== points) setBack(null);
    if (!back || back.points !== points) return backCtrl.current?.abort();
    if (back.other !== null) return;
    const t = setTimeout(() => setBack(null), 6000);
    return () => clearTimeout(t);
  }, [back, points]);
  useEffect(() => () => backCtrl.current?.abort(), []);

  /** Anderen Rückweg übernehmen: Er kommt als Zwischenstopp vor das Ziel */
  function takeOtherWay() {
    const via = back?.other?.via;
    if (via) change((list) => [...list.slice(0, -1), via, list[list.length - 1]], false);
  }

  // Wegpunkte, die auf einem Gipfel liegen
  const pointPeaks = useMemo(() => points.map((p) => peakAt(p)), [points]);

  const bbox = useMemo(() => boxOf(route?.line ?? points), [route, points]);
  // Beim Öffnen zählt die ganze gespeicherte Linie: Eine Rundtour reicht oft weit über ihre Wegpunkte hinaus
  const peaksBox = useMemo(() => (goal?.peaks ? boxOf(goal.peaks.map((x): LngLat => [x.lon, x.lat])) : null), [goal]);
  const savedBox = useMemo(() => (existing ? boxOf(JSON.parse(existing.line) as RoutePoint[]) : null), [existing]);

  const profile = useMemo(() => {
    if (!route || !route.routed) return [];
    let d = 0;
    return route.line.map((p, i) => {
      if (i > 0) d += haversine(route.line[i - 1][1], route.line[i - 1][0], p[1], p[0]);
      return { x: d, y: p[2] ?? null };
    });
  }, [route]);

  // Andere Route: Der gezoomte Bereich passt nicht mehr
  const routeChanged = useRef(false);
  useEffect(() => {
    routeChanged.current = range != null;
    setRange(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route]);
  const rangeLine = useMemo(() => {
    if (!range || !route) return null;
    const part = route.line.filter((_, i) => profile[i] && profile[i].x >= range[0] && profile[i].x <= range[1]);
    return part.length > 1 ? part : null;
  }, [range, route, profile]);
  function showAll() {
    setRange(null);
    if (bbox) cameraRef.current?.fitBounds(fitBox(bbox, mapSize, fit), { padding: fit, duration: 500 });
  }
  // Karte auf den gezoomten Bereich, beim Herauszoomen wieder auf die ganze Tour, nach einer Änderung der Route bleibt sie stehen
  useZoomFit(range, () => {
    if (routeChanged.current) {
      routeChanged.current = false;
      return;
    }
    const box = rangeLine ? boxOf(rangeLine) : bbox;
    if (box) cameraRef.current?.fitBounds(fitBox(box, mapSize, fit), { padding: fit, duration: 500 });
  });

  /** Jede Änderung der Punkte läuft hierüber, damit sie rückgängig gemacht werden kann */
  function change(fn: (list: LngLat[]) => LngLat[], straightNew = !follow) {
    const before = pointsRef.current;
    const next = fn(before);
    if (next === before) return;
    // Neue Abschnitte bekommen die eingestellte Art (Wegen folgen oder gerade)
    const old = new Set(before.map((_, i) => segKey(before, i)));
    const keys = new Set(straightRef.current);
    let touched = false;
    next.forEach((_, i) => {
      const k = segKey(next, i);
      if (i === 0 || old.has(k)) return;
      touched = true;
      if (straightNew) keys.add(k);
      else keys.delete(k);
    });
    if (touched) {
      straightRef.current = keys;
      setStraightKeys(keys);
    }
    undoStack.current.push(before);
    if (undoStack.current.length > 100) undoStack.current.shift();
    redoStack.current = [];
    redoPin.current = null;
    pointsRef.current = next;
    setPoints(next);
    setDirty(true);
    setHist((h) => h + 1);
  }

  function undo() {
    // Zuerst die rote Markierung, sie ist der jüngste Schritt
    if (pin) {
      redoPin.current = { pin, mode: pinMode };
      closePin();
      return;
    }
    const prev = undoStack.current.pop();
    if (!prev) return;
    redoStack.current.push(pointsRef.current);
    pointsRef.current = prev;
    setPoints(prev);
    setMoving(null);
    setDirty(true);
    setHist((h) => h + 1);
  }

  function redo() {
    const next = redoStack.current.pop();
    if (!next) {
      const last = redoPin.current;
      if (!last) return;
      redoPin.current = null;
      modeChosen.current = true;
      setPinMode(last.mode);
      setPin(last.pin);
      return;
    }
    undoStack.current.push(pointsRef.current);
    pointsRef.current = next;
    setPoints(next);
    setDirty(true);
    setHist((h) => h + 1);
  }

  /** Tippen auf die Karte: Punkt verschieben, auf der Linie einfügen oder hinten anhängen. Nahe Gipfel rasten ein. */
  // Eigene gefahrene Touren dünn auf der Karte (Menü → „Meine Touren zeigen“)
  const mine = useMemo<GeoJSON.Feature | null>(() => {
    if (!showMine) return null;
    const lines: number[][][] = [];
    for (const t of listTours()) {
      if (!t.line) continue;
      try {
        const l = JSON.parse(t.line) as number[][];
        if (l.length > 1) lines.push(l.map((q) => [q[0], q[1]]));
      } catch {
        // kaputte Linie überspringen
      }
    }
    return lines.length ? { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: lines } } : null;
  }, [showMine]);

  // Wegarten der aktuellen Route (beim Laden einer gespeicherten Planung aus der Datenbank)
  const ways = useMemo<WayMix | null>(() => {
    if (route?.ways) return route.ways;
    if (route && existing?.ways && !dirty) {
      try {
        return JSON.parse(existing.ways) as WayMix;
      } catch {
        return null;
      }
    }
    return null;
  }, [route, existing, dirty]);

  // Steile Stücke im Höhenprofil einfärben, wie bei gefahrenen Touren
  const grades = useMemo(
    () => gradeColors(profile.map((p) => ({ d: p.x, ele: p.y, speed: null, lat: 0, lon: 0, t: 0 }) as ProfilePoint)),
    [profile],
  );

  const gradePoints = useMemo(() => profile.map((p) => ({ d: p.x, ele: p.y, speed: null, lat: 0, lon: 0, t: 0 }) as ProfilePoint), [profile]);
  const highest = useMemo(() => Math.max(...profile.map((q) => q.y ?? -Infinity)), [profile]);
  // Route in Stücken gleicher Steigungsfarbe, flache Stücke grün wie im Höhenprofil
  const steepLine = useMemo<GeoJSON.FeatureCollection | null>(() => {
    if (!steep || !route || !grades.length) return null;
    const features: GeoJSON.Feature[] = [];
    let from = 0;
    for (let i = 1; i <= grades.length; i++) {
      if (i < grades.length && grades[i] === grades[from]) continue;
      const line = route.line.slice(from, i + 1).map((q) => [q[0], q[1]]);
      if (line.length > 1) features.push({ type: 'Feature', properties: { farbe: grades[from] ?? c.elevation }, geometry: { type: 'LineString', coordinates: line } });
      from = i;
    }
    return { type: 'FeatureCollection', features };
  }, [steep, route, grades, c.elevation]);
  const steepView = steep && !pc && !pin && points.length > 1 && !!steepLine;
  const closeSteep = () => { setSteep(false); setCursor(null); };
  // Ganze Route zeigen, sobald das kleinere Fenster steht
  useEffect(() => {
    if (!steepView || !bbox) return;
    const t = setTimeout(() => cameraRef.current?.fitBounds(fitBox(bbox, mapSize, fit), { padding: fit, duration: 500 }), 60);
    return () => clearTimeout(t);
  }, [steepView, panelH]); // eslint-disable-line react-hooks/exhaustive-deps

  function addPoint(raw: LngLat) {
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => {
      pending.current = null;
      if (Date.now() - markerHit.current < 600) return;
      const mpp = metersPerPx(raw[1], view?.zoom ?? 13);
      if (roundTap) return startRoundAt(snapToPeak(raw, mpp * 28));
      // Daneben getippt, aber nah an einem Punkt: dessen Menü öffnen (leichter zu treffen)
      if (moving == null) {
        const near = nearestPoint(raw, mpp * 30);
        if (near != null) return pointMenu(near);
      }
      const p = snapToPeak(raw, mpp * 28);
      if (moving != null) {
        // Rundtour: Start und Ziel wandern gemeinsam
        change((list) => list.map((q, k) => (k === moving || (loop && moving === 0 && k === list.length - 1) ? p : q)));
        setMoving(null);
        return;
      }
      // Noch kein Wegpunkt: erst eine Markierung, dann „Ans Ende“ oder „Zwischenstopp“ (wie bei Komoot).
      // Auf der Linie getippt: Zwischenstopp genau dort.
      if (needStart) return setStart(p);
      const at = insertIndex(raw, mpp * 22);
      setGoal(null);
      openPin(p, at);
    }, 250);
  }

  /** Nächster Wegpunkt innerhalb von maxM Metern (beim Rundkurs zählt das Ziel als Start) */
  function nearestPoint(p: LngLat, maxM: number): number | null {
    let best: number | null = null;
    let bestD = maxM;
    points.forEach((q, i) => {
      if (loop && i === points.length - 1) return;
      const d = flatDist(p, q);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  /** Langes Drücken auf einen Punkt: gleich verschieben */
  function onLongPress(raw: LngLat) {
    const near = nearestPoint(raw, metersPerPx(raw[1], view?.zoom ?? 13) * 36);
    if (near == null) return;
    markerHit.current = Date.now();
    setMoving(near);
  }

  /** Gipfel in der Nähe? Dann genau auf den Gipfel setzen */
  function snapToPeak(p: LngLat, maxM: number): LngLat {
    const dLat = maxM / 110_574;
    const dLon = maxM / (111_320 * Math.cos((p[1] * Math.PI) / 180));
    let best: LngLat = p;
    let bestD = maxM;
    for (const g of peaksInBounds([p[0] - dLon, p[1] - dLat, p[0] + dLon, p[1] + dLat], 50)) {
      const d = flatDist(p, [g.lon, g.lat]);
      if (d < bestD) {
        bestD = d;
        best = [g.lon, g.lat];
      }
    }
    return best;
  }

  /** Liegt der Tipp auf der Linie? Dann die Stelle in der Punkteliste, an der eingefügt wird */
  function insertIndex(p: LngLat, maxM: number): number | null {
    if (!route || draft || points.length < 2) return null;
    const line = route.line;
    let bestJ = -1;
    let bestD = maxM;
    for (let j = 0; j < line.length - 1; j++) {
      const d = segDist(p, line[j], line[j + 1]);
      if (d < bestD) {
        bestD = d;
        bestJ = j;
      }
    }
    if (bestJ < 0) return null;
    // Zu jedem Wegpunkt die Stelle auf der Linie (der Reihe nach)
    let from = 0;
    for (let i = 1; i < points.length; i++) {
      let idx = from;
      let dMin = Infinity;
      for (let j = from; j < line.length; j++) {
        const d = flatDist(points[i], line[j]);
        if (d < dMin) {
          dMin = d;
          idx = j;
        }
        if (d > dMin + 3000) break; // weit vorbei, weiter hinten kommt der Punkt nicht mehr
      }
      if (bestJ < idx) return i;
      from = idx;
    }
    return null;
  }

  /** Wegpunkt antippen: verschieben, entfernen, Start als Ziel */
  function pointMenu(i: number) {
    markerHit.current = Date.now();
    if (roundTap) return startRoundAt(points[i]);
    if (pending.current) {
      clearTimeout(pending.current);
      pending.current = null;
    }
    const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [
      { text: 'Verschieben', onPress: () => setMoving(i) },
      {
        text: 'Entfernen',
        style: 'destructive',
        onPress: () => {
          change((list) => list.filter((_, k) => k !== i));
        },
      },
    ];
    if (i === 0 && points.length >= 2 && !loop) buttons.splice(1, 0, { text: 'Auch als Ziel (Rundtour)', onPress: roundTrip });
    if (i > 0) {
      const isStraight = straightKeys.has(segKey(points, i));
      buttons.splice(1, 0, {
        text: isStraight ? 'Weg bis hier: Wegen folgen' : 'Weg bis hier: gerade Linie',
        onPress: () => setSegStraight(i, !isStraight),
      });
    }
    if (i === 0)
      buttons.splice(1, 0, {
        text: 'Mein Standort als Start',
        onPress: async () => {
          const pos = await waiting(currentPosition());
          if (!pos) return;
          change((list) => list.map((q, k) => (k === 0 || (loop && k === list.length - 1) ? pos : q)));
        },
      });
    buttons.push({ text: 'Abbrechen', style: 'cancel' });
    Alert.alert(pointName(i), undefined, buttons);
  }

  /** Rundtour an (zurück zum Start) oder wieder aus */
  function roundTrip() {
    if (!canLoop) return;
    // Die rote Markierung gehört mit zur Runde
    if (!loop && pin) addPin();
    checkBack.current = !loop;
    change((list) => (loop ? list.slice(0, -1) : [...list, list[0]]));
  }

  /** Start der Rundtour auf der Karte angetippt: zurück zum Fenster */
  function startRoundAt(p: LngLat) {
    setRoundTap(false);
    chooseRoundPlace(peakAt(p)?.name ?? 'Punkt auf der Karte', p);
  }
  function chooseRoundPlace(name: string, p: LngLat) {
    setRoundPlace({ name, p });
    setRoundFrom('ort');
    setRoundOpen(true);
  }

  /** Rundtouren in der gewünschten Länge ab dem gewählten Start suchen */
  async function findRounds(wanted: number, manyPeaks: boolean) {
    setRoundOpen(false);
    roundCtrl.current?.abort();
    const ctrl = new AbortController();
    roundCtrl.current = ctrl;
    setRounds({ part: 0, trips: [], at: 0 });
    const before = pointsRef.current;
    const start = roundStart.p ?? (await locateMe());
    if (ctrl.signal.aborted) return;
    if (!start) {
      setRounds(null);
      return Alert.alert('Kein Start', 'Dein Standort ist nicht verfügbar. Wähle unter „Rundtour vorschlagen“ einen anderen Start.');
    }
    // Die erste gute Runde steht gleich auf der Karte, die übrigen kommen dazu
    const shown: RoundTrip[] = [];
    const { trips: all, failed } = await suggestRoundTrips(start, wanted, manyPeaks, kind.profile, kind.kind, ctrl.signal, (part, trip) => {
      if (ctrl.signal.aborted) return;
      setRounds((r) => r && { ...r, part });
      if (!trip || shown.length >= 4 || shown.some((x) => sameTrip(x, trip))) return;
      shown.push(trip);
      // Nur zeigen, wenn inzwischen nicht von Hand weitergeplant wurde
      if (shown.length === 1 && pointsRef.current === before) showRound([trip], 0, part);
      else setRounds((r) => r && { ...r, trips: [...shown] });
    });
    if (ctrl.signal.aborted) return;
    const trips = [...shown, ...all.filter((x) => !shown.some((y) => sameTrip(x, y)))].slice(0, 4);
    if (shown.length) return setRounds((r) => r && { ...r, part: 1, trips });
    if (!trips.length) return setRounds({ part: 1, trips, at: 0, text: failed ? 'Der Routendienst ist gerade nicht erreichbar' : 'Keine passende Rundtour gefunden, versuch eine andere Distanz' });
    if (pointsRef.current === before) showRound(trips, 0);
    else setRounds((r) => ({ ...r, part: 1, trips, at: 0 }));
  }

  function showRound(trips: RoundTrip[], at: number, part = 1) {
    setRounds((r) => ({ part, trips, at, folded: r?.folded }));
    closePin();
    fitNext.current = true;
    change(() => trips[at].points, false);
  }

  /** Suche beenden, schon gefundene Runden bleiben */
  function stopRounds() {
    roundCtrl.current?.abort();
    setRounds((r) => (r?.trips.length ? { ...r, part: 1 } : null));
  }

  const foldRounds = (folded: boolean) => setRounds((r) => r && { ...r, folded });
  const toggleRounds = () => foldRounds(!rounds?.folded);
  const foldSwipe = useSwipe(toggleRounds, toggleRounds);

  function closeRounds() {
    roundCtrl.current?.abort();
    setRounds(null);
  }

  function reverse() {
    if (points.length < 2) return;
    // Umgekehrt führt Abschnitt i zum bisherigen Punkt n-1-i: Art des Abschnitts mitnehmen
    const n = points.length;
    const was = points.map((_, i) => i > 0 && straightKeys.has(segKey(points, i)));
    const next = [...points].reverse();
    const keys = new Set<string>();
    for (let i = 1; i < n; i++) if (was[n - i]) keys.add(segKey(next, i));
    undoStack.current.push(points);
    redoStack.current = [];
    redoPin.current = null;
    pointsRef.current = next;
    straightRef.current = keys;
    setStraightKeys(keys);
    setPoints(next);
    setDirty(true);
    setHist((h) => h + 1);
  }

  /** Abschnitt bis Punkt i: gerade Linie oder Wegen folgen */
  function setSegStraight(i: number, on: boolean) {
    const keys = new Set(straightKeys);
    if (on) keys.add(segKey(points, i));
    else keys.delete(segKey(points, i));
    setStraightKeys(keys);
    setDirty(true);
  }

  /** Alle Abschnitte auf einmal umstellen */
  function setAllStraight(on: boolean) {
    setStraightKeys(on ? new Set(points.map((_, i) => segKey(points, i)).slice(1)) : new Set());
    setDirty(true);
  }

  function planInput(n: string) {
    return {
      name: n,
      sport,
      waypoints: JSON.stringify(points.map((q, i) => (i > 0 && straightKeys.has(segKey(points, i)) ? [q[0], q[1], 1] : q))),
      line: JSON.stringify(route!.line),
      routed: route!.routed ? 1 : 0,
      distance: route!.distance,
      ascent: route!.ascent,
      descent: route!.descent,
      duration: route!.duration,
      ways: route!.ways ? JSON.stringify(route!.ways) : null,
    };
  }

  /**
   * Speichern. Bei einer schon gespeicherten Planung mit Änderungen fragt die App,
   * ob diese Planung aktualisiert oder eine neue angelegt wird.
   */
  function save(then?: (id: number) => void, update = false) {
    // Die Route wird noch gesucht: speichern, sobald sie da ist
    if (draft) return setSaveNext({ then, update });
    if (!route || points.length < 2) return;
    const doSave = (n: string, asNew: boolean) => {
      closeRounds();
      const nid = savePlan(asNew ? null : planId, planInput(n));
      if (rating != null) setPlanRating(nid, rating);
      setPlanId(nid);
      setName(n);
      setDirty(false);
      then?.(nid);
    };
    const askName = (title: string, preset: string) =>
      setNameDialog({ title, preset, onDone: (v) => doSave(v || preset || defaultPlanName(), true) });
    if (!planId) return name ? doSave(name, true) : askName('Name der Planung', '');
    if (!dirty) return then?.(planId);
    if (update) return doSave(name, false);
    Alert.alert('Änderungen speichern', undefined, [
      { text: `„${name}“ aktualisieren`, onPress: () => doSave(name, false) },
      { text: 'Als neue Planung speichern', onPress: () => askName('Name der neuen Planung', `${name} (2)`) },
      { text: 'Abbrechen', style: 'cancel' },
    ]);
  }

  const [saveNext, setSaveNext] = useState<null | { then?: (id: number) => void; update: boolean }>(null);
  useEffect(() => {
    if (!saveNext || draft) return;
    setSaveNext(null);
    save(saveNext.then, saveNext.update);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveNext, draft]);

  // Zurück mit ungespeicherten Punkten: erst fragen
  const navigation = useNavigation();
  const [leaving, setLeaving] = useState<null | (() => void)>(null);
  /** Bildschirm ohne Nachfrage verlassen, sobald die Sperre aufgehoben ist */
  const leave = (go: () => void) => setLeaving(() => go);
  useEffect(() => leaving?.(), [leaving]);
  usePreventRemove(dirty && (points.length > 0 || !!planId) && !leaving, ({ data }) => {
    const go = () => leave(() => navigation.dispatch(data.action));
    Alert.alert('Planung noch nicht gespeichert', undefined, [
      ...((route || draft) && points.length > 1 ? [{ text: 'Speichern', onPress: () => save(fromRecording ? backToRecording : go, true) }] : []),
      { text: 'Verwerfen', style: 'destructive' as const, onPress: go },
      { text: 'Weiter planen', style: 'cancel' as const },
    ]);
  });

  /** Namensvorschlag wie bei Aufzeichnungen: Sportart und Datum, z. B. „Radtour 08.12.2026“ */
  function defaultPlanName() {
    return `${sportWord(sport)} ${new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}`;
  }

  function rename() {
    setNameDialog({
      title: 'Planung umbenennen',
      preset: name,
      onDone: (n) => {
        if (!n) return;
        setName(n);
        if (planId) renamePlan(planId, n);
      },
    });
  }

  function saveAsNew() {
    if (!route || points.length < 2) return;
    setNameDialog({
      title: 'Als neue Planung speichern',
      preset: name ? `${name} (2)` : '',
      onDone: (n) => {
        const nid = savePlan(null, planInput(n || defaultPlanName()));
        if (rating != null) setPlanRating(nid, rating);
        setPlanId(nid);
        setName(n);
        setDirty(false);
      },
    });
  }

  /** Karte entlang der Route für unterwegs ohne Netz speichern (gleicher Kartentyp, sonst Standard) */
  async function saveOffline() {
    if (!bbox) return;
    const pad = 0.01;
    const styleUrl = typeof mapStyle === 'string' ? mapStyle : (MAP_TYPES[0].style as string);
    try {
      OfflineManager.setTileCountLimit(200000);
      await waiting(OfflineManager.createPack(
        {
          mapStyle: styleUrl,
          bounds: [bbox[0] - pad, bbox[1] - pad, bbox[2] + pad, bbox[3] + pad],
          minZoom: 10,
          maxZoom: 15,
          metadata: { name: `Tour: ${name || 'Planung'}`, style: typeof mapStyle === 'string' ? 'Kartentyp der Planung' : 'Standard' },
        },
        () => {},
        (_p, err) => Alert.alert('Download-Fehler', err.message),
      ));
      Alert.alert('Offline-Karte wird geladen', 'Den Fortschritt siehst du unter Einstellungen → Karten → Offline-Karten verwalten.');
    } catch (e) {
      Alert.alert('Offline-Karte nicht möglich', String(e));
    }
  }

  // Touren zu dieser Planung, auch ohne Nachfahren (planLink.ts). `version`: nach dem Umstellen von Hand neu lesen
  const [version, setVersion] = useState(0);
  const { runs, done } = useMemo(() => {
    const plan = planId ? getPlan(planId) : null;
    const list = plan ? (linkPlans([plan], listTours(), speedKindOf).get(plan.id) ?? []) : [];
    return { runs: list, done: plan ? doneAt(plan, list) : null };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId, dirty, version]);
  function markDone(on: boolean) {
    if (!planId) return;
    // Passt schon eine Tour, genügt es, die Angabe von Hand wieder zu löschen
    setPlanDone(planId, on ? (runs.length ? null : Date.now()) : runs.length ? 0 : null);
    setVersion((v) => v + 1);
  }

  function toggleMine() {
    setShowMine((v) => {
      setSetting('planShowMine', v ? '0' : '1');
      return !v;
    });
  }

  function confirmDelete() {
    if (!planId) return;
    Alert.alert('Planung löschen?', 'Sie bleibt 30 Tage im Papierkorb (Einstellungen) und lässt sich dort wiederherstellen.', [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Löschen', style: 'destructive', onPress: () => { deletePlan(planId); leave(() => router.back()); } },
    ]);
  }


  function backToRecording(nid: number) {
    setSetting('guideTour', `p:${nid}`);
    setSetting('guideBack', '');
    leave(() => router.back());
  }

  function follow_() {
    save((nid) => {
      setSetting('guideTour', `p:${nid}`);
      leave(() => router.navigate('/'));
    });
  }

  /** Zwischenstopp auf einem Gipfel: Er steht mit Berg-Symbol statt einer Zahl auf der Karte */
  const isGoal = (i: number) => i === points.length - 1 && points.length > 1 && !noGoal;
  const viaPeak = (i: number) => (i > 0 && !isGoal(i) ? pointPeaks[i] : null);
  const marker = (i: number) => (i === 0 ? 'A' : isGoal(i) ? (loop ? 'A' : 'B') : viaPeak(i)?.name ?? String(points.slice(1, i + 1).filter((_, k) => !viaPeak(k + 1)).length));
  const pointName = (i: number) => viaPeak(i)?.name ?? `Punkt ${marker(i)}`;

  // Rundtour vorschlagen: mögliche Starts. Ohne Wahl gilt der Anfang der Planung, sonst die Markierung, sonst der Standort.
  const roundStarts: RoundStart[] = [
    ...(points.length ? [{ id: 'a', label: 'Punkt A der Planung', p: points[0] }] : []),
    ...(pin && !points.length ? [{ id: 'pin', label: pin.title === 'Wegpunkt' ? 'Markierung auf der Karte' : pin.title, p: pin.p }] : []),
    { id: 'ich', label: 'Mein Standort' },
    { id: 'zuhause', label: 'Zuhause', detail: home?.name ?? 'In den Einstellungen unter „Profil“ festlegen', p: home ? [home.lon, home.lat] : undefined, off: !home },
    ...(roundPlace ? [{ id: 'ort', label: roundPlace.name, p: roundPlace.p }] : []),
  ];
  const roundStart = roundStarts.find((x) => x.id === roundFrom && !x.off) ?? roundStarts[0];
  const roundTitle = rounds ? (rounds.part < 1 ? `Suche Rundtour ${Math.min(4, Math.max(rounds.trips.length, Math.floor(rounds.part * 4)) + 1)} von 4` : `Rundtour ${rounds.at + 1} von ${rounds.trips.length}`) : '';

  const pinIsStart = !!pin && points.length === 0 && pinMode === 'start';
  // Vorgegebenes Ziel: Der Weg dorthin braucht den Standort als Start
  const pinWaits = !!pin && points.length === 0 && !pinIsStart && !pin.me;
  // Zwischenstopp mitten in der Route: sagen, zwischen welche Punkte er kommt
  const pinPos = pin ? withPin(points, pin, pinMode, noGoal).pos : 0;
  const pinBetween = pinMode === 'zwischen' && pinPos > 0 && pinPos < points.length;
  // Mit der roten Markierung zusammen reichen zwei Punkte für eine Rundtour
  const canLoop = points.length > 1 || (!!pin && !pinWaits && withPin(points, pin, pinMode, noGoal).next.length > 1);
  // Auf der Karte: die Route oder, solange sie gesucht wird, die schon bekannten Stücke
  const drawn = draft ?? route;
  // Bis der Weg da ist: dünne gerade Linien, damit man sofort sieht, wohin es geht
  const openLines: LngLat[][] = [...(draft?.open ?? [])];
  if (pin && !preview) {
    const { part } = withPin(points, pin, pinMode, noGoal);
    if (part.length > 1 && part.every(Boolean)) openLines.push(part);
  }
  // Eine Anzeige für alles, worauf man wartet, erst nach einer halben Sekunde
  const waitsForMe = !!pin && pinWaits && pin.me === undefined;
  const busy = useSlow(!!draft || waits > 0 || (!!rounds && rounds.part < 1) || waitsForMe || (!!pin && !preview && !pinIsStart && !pinWaits));
  // Liegt an der Stelle kein Weg (z. B. mitten im Feld), hört der gefundene Weg davor auf
  const missed = pin && preview && pin.follow && !preview.failed ? Math.min(...preview.line.map((q) => flatDist(q, pin.p))) : 0;
  const pinInfo = pinIsStart
    ? pin?.me ? `${shortKm(flatDist(pin.me, pin.p))} von dir` : pin?.me === null ? 'Kein Standort' : 'Standort wird bestimmt …'
    : pinWaits
      ? ''
      : !preview
        ? 'Weg wird gesucht …'
        : preview.failed
          ? 'Kein Weg gefunden, gerade Linie'
          : pinBetween
            ? `Kommt zwischen ${marker(pinPos - 1)} und ${marker(pinPos)}: ${shortKm(preview.distance)}`
            : missed > MISSED
              ? `Weg endet ${shortKm(missed)} davor, sonst „Gerade Linie“`
              : `Weg bis hier: ${shortKm(preview.distance)}`;
  const pinModes: { id: PinMode; label: string; off?: boolean }[] = [
    // Gibt es schon ein Ziel, geht die Tour danach weiter: Es wird zum Zwischenstopp
    { id: 'ende', label: points.length < 2 || noGoal ? 'Ziel' : loop ? 'Ans Ende' : 'Neues Ziel', off: points.length === 0 && !pin?.me },
    { id: 'zwischen', label: 'Zwischenstopp', off: points.length === 0 && !pin?.me },
  ];

  const modeChoice = ({ id, label, off }: (typeof pinModes)[number]) => (
    <Choice key={id} label={label} on={pinMode === id} disabled={off} onPress={() => { modeChosen.current = true; setPinMode(id); }} />
  );

  function openRounds() {
    setRoundFrom('');
    setRoundOpen(true);
  }

  /** Zurück zur Planen-Liste, wenn man von dort kommt, sonst zur vorigen Seite */
  function goBack() {
    if (from === 'planen' || !router.canGoBack()) router.dismissTo('/planen');
    else router.back();
  }

  /** Gipfel aus der Liste der Tourdaten auf der Karte zeigen, das Fenster klappt dafür zu */
  function showPeak(p: Peak) {
    setProfileOpen(false);
    cameraRef.current?.flyTo({ center: [p.lon, p.lat], zoom: Math.max(view?.zoom ?? 14, 14), duration: 700 });
  }
  // Ganz aufgeklappt bleibt von der Karte nur ein Streifen, dort würden sich Knöpfe und Maßstab überdecken
  const sheetFull = !pc && !pin && points.length > 1 && profileOpen && !steepView;

  const mapButtons = (
    <>
      <MapRoundButton icon={ArrowLeft} label="Zurück" onPress={steepView ? closeSteep : goBack} style={pc ? undefined : { position: 'absolute', top, left: FLOAT_GAP }} />
      {pc && <Text style={{ flex: 1, fontSize: 17, fontWeight: '800', color: c.text }} numberOfLines={1}>{name || 'Tour planen'}</Text>}
      {!steepView && <MapRoundButton icon={Ellipsis} label="Mehr" onPress={() => setMenu(true)} style={pc ? undefined : { position: 'absolute', top, right: FLOAT_GAP }} />}
    </>
  );

  // Teile des unteren Fensters (am PC der Seitenleiste)
  const intro = (
    <Text style={{ fontSize: 17, lineHeight: 24, fontWeight: '600', color: c.text, paddingHorizontal: 4 }} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8} allowFontScaling={false}>
      {needStart
        ? `Wo beginnt die Tour zu ${goal.peaks && goal.peaks.length > 1 ? goal.title : `„${goal.title}“`}? Tippe auf die Karte oder suche einen Ort.`
        : points.length === 0
        ? 'Wo beginnt deine Tour? Tippe auf die Karte oder wähle hier den Start.'
        : 'Der Start steht. Tippe jetzt auf die Karte oder suche den nächsten Punkt.'}
    </Text>
  );
  // Direkt über „Speichern“ und „Nachfahren“, gleich breit
  const search = (
    <View style={styles.tools}>
      <Button fixed big variant="secondary" icon={Search} title="Ort suchen" style={styles.half} onPress={() => setSearchOpen(true)} />
      <Button fixed big variant="secondary" icon={Mountain} title="Gipfel" style={styles.half} onPress={choosePeaks} />
    </View>
  );
  // Nur am Anfang: Start oder Rundtour mit einem Tipp
  const quick = points.length === 0 ? (
        <Pressable onPress={startHere} style={[styles.searchBox, { backgroundColor: c.surface2 }]}>
          <LocateFixed size={18} color={c.accent} />
          <Text style={{ flex: 1, fontSize: 17, fontWeight: '600', color: c.text }} numberOfLines={1} allowFontScaling={false}>Mein Standort als Start</Text>
        </Pressable>
      ) : points.length === 1 && (
        // Statt der Startauswahl, so bleibt das Fenster gleich hoch
        <Pressable onPress={openRounds} style={[styles.searchBox, { backgroundColor: c.surface2 }]}>
          <Repeat size={18} color={c.accent} />
          <Text style={{ flex: 1, fontSize: 17, fontWeight: '600', color: c.text }} numberOfLines={1} allowFontScaling={false}>Rundtour ab hier vorschlagen</Text>
        </Pressable>
  );
  // Während der Suche passen die alten Werte nicht mehr
  const shown = draft ? null : route;
  const shownTimes = shown && times;
  // Welche Zeit hier steht, legt die Einstellung „Zeit beim Planen“ fest. Bei „Beides“ steht der Durchschnitt in der Beschriftung.
  const own = shownTimes?.own ?? null;
  const timeLabel = own == null ? (times?.mode === 'durchschnitt' ? 'Zeit' : 'Ø-Zeit') : times?.mode === 'beide' ? `Zeit (Ø ${shortTime(shownTimes!.average, own)})` : 'Deine Zeit';
  const none = draft ? '…' : '–';
  const values = (
    <ValueGrid
      fixed
      large
      gap={8}
      columns={3}
      items={[
        { label: timeLabel, value: shownTimes ? duration(own ?? shownTimes.average) : none },
        { label: 'Distanz', value: shown ? kmExact(shown.distance) : none },
        { label: 'Gipfel', value: shown ? String(routePeaks.length) : none },
        { label: 'Aufstieg', value: shown?.routed ? meters(shown.ascent) : none },
        { label: 'Abstieg', value: shown?.routed ? meters(shown.descent) : none },
        { label: 'Ø-Tempo', value: shown && times && times.main > 0 ? kmh(shown.distance / times.main) : none },
      ]}
    />
  );
  const details = route && (
    <>
      {times && times.mode !== 'durchschnitt' && times.own == null && (
        <Text style={{ fontSize: 13, lineHeight: 18, color: c.muted, textAlign: 'center', paddingTop: 8 }}>
          Deine eigene Zeit erscheint, sobald du mit „{sp?.name ?? 'dieser Sportart'}“ mindestens 5 km aufgezeichnet hast.
        </Text>
      )}
      {done && (
        <Pressable disabled={!runs.length} onPress={() => router.push(`/tour/${runs[0].id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10, paddingHorizontal: 4 }}>
          <DoneMark />
          <Text style={{ flex: 1, fontSize: 17, fontWeight: '600', color: c.accentText }}>Gemacht am {dateLong(done)}{runs.length > 1 ? `, insgesamt ${runs.length}×` : ''}</Text>
          {runs.length > 0 && <ChevronRight size={20} color={c.muted} />}
        </Pressable>
      )}
      {profile.filter((p) => p.y != null).length > 1 && (
        <PlanSection title="Höhenprofil" right={<Chip fit small label="Auf Karte zeigen" active={steep} icon={<MapIcon size={15} color={steep ? c.accentText : c.text} />} onPress={() => setSteep(!steep)} />}>
          {/* Platz über dem Diagramm für die Werte am Cursor */}
          <View style={{ paddingTop: 8 }}>
            <ProfileChart data={profile} unit="m" color={c.elevation} height={144} bands={grades} cursor={cursor} onCursor={setCursor} onRelease={releaseCursor} xRange={range} onZoom={setRange} label={(i) => `${km(profile[i].x)} · ${profile[i].y != null ? meters(profile[i].y!) : '–'}`} />
          </View>
          <GradeLegend />
          <ZoomFoot
            text={range ? `${km(range[1] - range[0])}${rangeLine ? climbText(rangeLine.map((p) => ({ ele: p[2] ?? null }))) : ''}` : null}
            hint="Ziehen zeigt die Stelle, zwei Finger zoomen"
            onReset={showAll}
          />
        </PlanSection>
      )}
      {ways && <PlanSection title="Wegarten"><WayBar ways={ways} /></PlanSection>}
      {routePeaks.length > 0 && (
        <PlanSection title={routePeaks.length === 1 ? '1 Gipfel' : `${routePeaks.length} Gipfel`}>
          <View>
            {routePeaks.map((p, i) => (
              <Pressable key={`${p.id}-${i}`} onPress={() => showPeak(p)} accessibilityRole="button" accessibilityHint="Zeigt den Gipfel auf der Karte" style={[styles.peakRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
                <PeakPin />
                <Text style={{ flex: 1, fontSize: 17, fontWeight: '600', color: c.text }} numberOfLines={1}>{p.name}</Text>
                <Text style={{ fontSize: 17, fontWeight: '600', color: c.text }}>{meters(p.ele)}</Text>
              </Pressable>
            ))}
          </View>
        </PlanSection>
      )}
    </>
  );
  const at = cursor != null ? profile[cursor] : null;
  const percent = (g: number | null) => (g == null ? '–' : `${Math.round(g).toLocaleString('de-DE').replace('-', '−')} %`);
  const steepPanel = route && (
    <View onLayout={(e) => setPanelH(Math.round(e.nativeEvent.layout.height))} style={[styles.panel, { backgroundColor: c.surface }, shadow]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', height: 28, paddingHorizontal: 6 }}>
        <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: c.text }} allowFontScaling={false}>Höhenprofil</Text>
        <Pressable hitSlop={10} onPress={closeSteep} accessibilityLabel="Zurück zur Planung">
          <X size={24} color={c.text} />
        </Pressable>
      </View>
      {/* Gleich hoch mit und ohne Cursor */}
      <View style={{ height: 48 }}>
      <ValueGrid
        fixed
        large
        columns={3}
        items={at
          ? [{ label: 'Distanz', value: km(at.x) }, { label: 'Höhe', value: at.y != null ? meters(at.y) : '–' }, { label: 'Steigung', value: percent(gradeAt(gradePoints, cursor!, 60)) }]
          : [{ label: 'Aufstieg', value: meters(route.ascent) }, { label: 'Abstieg', value: meters(route.descent) }, { label: 'Höchster Punkt', value: Number.isFinite(highest) ? meters(highest) : '–' }]}
      />
      </View>
      <ProfileChart data={profile} unit="m" color={c.elevation} height={150} bands={grades} cursor={cursor} onCursor={setCursor} onRelease={releaseCursor} xRange={range} onZoom={setRange} />
      <GradeLegend />
      <ZoomFoot
        text={range ? `${km(range[1] - range[0])}${rangeLine ? climbText(rangeLine.map((p) => ({ ele: p[2] ?? null }))) : ''}` : null}
        hint="Ziehen zeigt die Stelle, zwei Finger zoomen"
        onReset={showAll}
      />
    </View>
  );
  // Vier gleich breite Knöpfe, in jedem Zustand an derselben Stelle
  const tools = (
    <View style={styles.tools}>
      <Tool icon={Undo2} label="Zurück" disabled={!pin && undoStack.current.length === 0} onPress={undo} />
      <Tool icon={Redo2} label="Vor" disabled={redoStack.current.length === 0 && !redoPin.current} onPress={redo} />
      <Tool icon={Repeat} label="Rundtour" active={loop} disabled={!canLoop} onPress={roundTrip} />
      <Tool icon={ArrowLeftRight} label="Umkehren" disabled={points.length < 2} onPress={reverse} />
    </View>
  );
  const finish = (
    <View style={styles.tools}>
      <Button fixed big variant="secondary" icon={Save} title={dirty || !planId ? 'Speichern' : 'Gespeichert'} style={styles.half} disabled={(!route && !draft) || !!saveNext} onPress={() => save(fromRecording ? backToRecording : undefined)} />
      {!IS_WEB && <Button fixed big icon={Navigation} title="Nachfahren" style={styles.half} disabled={(!route && !draft) || !!saveNext} onPress={follow_} />}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {/* Zurück nur über den Pfeil: Beim Ziehen im Höhenprofil würde sonst die ganze Seite mitwischen */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <View style={{ flex: 1, flexDirection: pc ? 'row' : 'column' }}>
      <View style={{ flex: 1 }}>
        {(existing || center) && appActive ? (
        <AppMap
          style={StyleSheet.absoluteFill}
          mapStyle={mapStyle}
          cameraRef={cameraRef}
          controlsTop={top + MAP_BUTTON + 8}
          bare={sheetFull}
          controlsBottom={FLOAT_GAP + (pin ? pinH + 8 : pc ? 0 : panelH + 8)}
          extras={[
            // Sportart als Knopf auf der Karte (spart die Zeile unten)
            <SportPicker key="sport" sports={sports} value={sport} onChange={(s) => { setSport(s); setDirty(true); }} mapButton />,
            route && !IS_WEB && <MapRoundButton key="offline" icon={CloudDownload} label="Karte offline speichern" onPress={saveOffline} />,
          ]}
          controls={[
            <PeakButton key="gipfel" peaks={peakSwitch} />,
            <MapRoundButton key="alles" icon={Expand} label="Ganze Tour zeigen" disabled={!bbox} onPress={showAll} />,
            <MapRoundButton key="ort" icon={LocateFixed} label="Mein Standort" onPress={locate} />,
            <MapTypeButton key="typ" scope="planen" />,
          ]}
          onRegionDidChange={(e) => {
            const v = e.nativeEvent;
            setView({ center: v.center as LngLat, zoom: v.zoom });
            setArea((prev) => peakArea(prev, v.bounds as PeakArea['bounds'], v.zoom));
          }}
          onLongPress={(e) => { if (!steepView) onLongPress(e.nativeEvent.lngLat as LngLat); }}
          onPress={(e) => {
            // Beim Ansehen der Steigungen soll kein Punkt dazukommen
            if (!steepView) addPoint(e.nativeEvent.lngLat as LngLat);
          }}
        >
          {savedBox ? (
            <MapCamera ref={cameraRef} initialViewState={{ bounds: fitBox(savedBox, mapSize, fit), padding: fit }} />
          ) : goal?.peaks && points.length === 0 && peaksBox ? (
            <MapCamera ref={cameraRef} initialViewState={{ bounds: fitBox(peaksBox, mapSize, fit), padding: fit }} />
          ) : (
            <MapCamera ref={cameraRef} initialViewState={{ center: center ?? FALLBACK, zoom: 13 }} />
          )}
          <UserLocation />
          <PeakLayer mode={peakSwitch.mode} area={area} reached={routePeaks} onPress={(p) => { if (!steepView) addPoint([p.lon, p.lat]); }} />
          {mine && (
            <GeoJSONSource id="meine" data={mine}>
              <Layer id="meine-linien" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#7048E8', 'line-width': 2.5, 'line-opacity': 0.55 }} />
            </GeoJSONSource>
          )}
          {drawn && (
            <GeoJSONSource id="plan" data={partsFeature(drawn, true)}>
              <Layer id="plan-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 8 }} />
              <Layer id="plan-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.track, 'line-width': 5 }} />
            </GeoJSONSource>
          )}
          {drawn && (
            // Gerade Abschnitte (Wegen folgen aus) gestrichelt
            <GeoJSONSource id="plan-gerade" data={partsFeature(drawn, false)}>
              <Layer id="plan-gerade-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.8 }} />
              <Layer id="plan-gerade-line" type="line" layout={{ 'line-cap': 'butt', 'line-join': 'round' }} paint={{ 'line-color': c.track, 'line-width': 5, 'line-dasharray': [1.5, 1.2] }} />
            </GeoJSONSource>
          )}
          {steepLine && (
            <GeoJSONSource id="steigung" data={steepLine}>
              <Layer id="steigung-rand" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 10 }} />
              <Layer id="steigung-linie" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': ['get', 'farbe'], 'line-width': 5 }} />
            </GeoJSONSource>
          )}
          {rangeLine && !steepLine && (
            <GeoJSONSource id="bereich" data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: rangeLine.map((q) => [q[0], q[1]]) } }}>
              <Layer id="bereich-rand" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 10 }} />
              <Layer id="bereich-linie" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': ZOOM_COLOR, 'line-width': 6 }} />
            </GeoJSONSource>
          )}
          {openLines.length > 0 && (
            // Weg wird noch gesucht
            <GeoJSONSource id="offen" data={{ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: openLines } }}>
              <Layer id="offen-rand" type="line" layout={{ 'line-cap': 'butt' }} paint={{ 'line-color': '#ffffff', 'line-width': 4, 'line-opacity': 0.8 }} />
              <Layer id="offen-linie" type="line" layout={{ 'line-cap': 'butt' }} paint={{ 'line-color': c.track, 'line-width': 2, 'line-dasharray': [4, 3] }} />
            </GeoJSONSource>
          )}
          {pin && preview && (
            // Weg zur roten Markierung, heller als die fertige Route
            <GeoJSONSource id="vorschau" data={partsFeature(preview, null)}>
              <Layer id="vorschau-rand" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 8 }} />
              <Layer id="vorschau-linie" type="line" layout={{ 'line-cap': 'butt', 'line-join': 'round' }} paint={{ 'line-color': c.track, 'line-width': 5, 'line-opacity': 0.75, 'line-dasharray': [2, 0.6] }} />
            </GeoJSONSource>
          )}
          {pin && (
            <MapMarker id="markierung" lngLat={pin.p} anchor="bottom">
              <MapPin size={36} color="#E03131" fill="#E03131" strokeWidth={1.5} />
            </MapMarker>
          )}
          {needStart && goal.peaks?.map((x) => (
            <MapMarker key={x.id} id={`gipfel${x.id}`} lngLat={[x.lon, x.lat]}>
              <PeakPin />
            </MapMarker>
          ))}
          {needStart && !goal.peaks && (
            <MapMarker id="ziel" lngLat={goal.p} anchor="bottom">
              <MapPin size={36} color="#E03131" fill="#E03131" strokeWidth={1.5} />
            </MapMarker>
          )}
          {points.map((p, i) =>
            loop && i === points.length - 1 ? null : (
            <MapMarker key={`${i}-${p[0]}-${p[1]}`} id={`wp${i}`} lngLat={p} onPress={() => { if (!steepView) pointMenu(i); }}>
              {/* Unsichtbarer Rand: größere Fläche zum Antippen */}
              <View style={{ padding: 10 }}>
              {viaPeak(i) ? (
                <View style={moving === i && styles.movingPeak}><PeakPin /></View>
              ) : (
              <View
                style={[
                  styles.wp,
                  { backgroundColor: i === 0 ? POINT.start : marker(i) === 'B' ? POINT.end : POINT.via },
                  moving === i && { borderColor: '#FFD43B', borderWidth: 3, transform: [{ scale: 1.2 }] },
                ]}
              >
                <Text style={styles.wpText}>{marker(i)}</Text>
              </View>
              )}
              </View>
            </MapMarker>
            ),
          )}
          {cursor != null && route?.line[cursor] && (
            <MapMarker id="cursor" lngLat={[route.line[cursor][0], route.line[cursor][1]]}>
              <View style={styles.cursorDot} />
            </MapMarker>
          )}
        </AppMap>
        ) : (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', gap: 10 }]}>
            <ActivityIndicator color={c.accent} />
            <Text style={{ fontSize: 15, color: c.muted }}>Standort wird bestimmt …</Text>
          </View>
        )}
        {!pc && mapButtons}
        {(moving != null || error || back || rounds || roundTap || ordered === points) && (
          <View style={[styles.notes, { top: top + MAP_BUTTON + 8 }]}>
            {moving != null && (
              <MapHint ask text={`Tippe auf die neue Stelle für ${pointName(moving)}`} onClose={() => setMoving(null)} />
            )}
            {roundTap && (
              <MapHint ask text="Tippe auf den Start der Rundtour" onClose={() => setRoundTap(false)} />
            )}
            {ordered === points && moving == null && (
              <MapHint
                icon={<List size={18} color={c.accent} />}
                text="Kürzeste Reihenfolge, hier ändern"
                onPress={() => setListOpen(true)}
                onClose={() => setOrdered(null)}
              />
            )}
            {rounds && (rounds.folded ? (
              <View {...foldSwipe} style={[styles.folded, { backgroundColor: c.surface }, shadow]}>
                <SheetHandle label="Vorschläge aufklappen" onPress={() => foldRounds(false)} />
                <Pressable onPress={() => foldRounds(false)} accessibilityRole="button" style={styles.foldedRow}>
                  <Repeat size={18} color={c.accent} />
                  <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }} allowFontScaling={false}>{roundTitle}</Text>
                </Pressable>
              </View>
            ) : (
              <View {...(rounds.text ? {} : foldSwipe)} style={[styles.noteCard, { backgroundColor: c.surface }, pc && { width: 420 }, shadow]}>
                <SheetHandle label="Vorschläge einklappen" onPress={rounds.text ? undefined : () => foldRounds(true)} />
                {/* Zwei gleich hohe Zeilen, ob gesucht wird oder nicht */}
                <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
                  <View style={styles.roundRow}>
                    <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: c.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} allowFontScaling={false}>{rounds.text ? 'Rundtour vorschlagen' : roundTitle}</Text>
                    {rounds.trips.length > 1 && (
                      <>
                        <RoundButton icon={ChevronLeft} label="Vorherige Rundtour" onPress={() => showRound(rounds.trips, (rounds.at + rounds.trips.length - 1) % rounds.trips.length, rounds.part)} />
                        <RoundButton icon={ChevronRight} label="Nächste Rundtour" onPress={() => showRound(rounds.trips, (rounds.at + 1) % rounds.trips.length, rounds.part)} />
                      </>
                    )}
                    <Pressable hitSlop={10} onPress={() => (rounds.text ? closeRounds() : setRounds({ ...rounds, folded: true }))} accessibilityLabel={rounds.text ? 'Hinweis schließen' : 'Vorschläge einklappen'}>
                      <X size={22} color={c.text} />
                    </Pressable>
                  </View>
                  <View style={styles.roundRow}>
                    <Text style={{ flex: 1, fontSize: 15, color: c.muted }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} allowFontScaling={false}>
                      {rounds.text ?? (rounds.trips.length ? roundText(rounds.trips[rounds.at]) + (rounds.trips[rounds.at].points !== points ? ' · von dir geändert' : '') : 'Das kann eine Minute dauern')}
                    </Text>
                    {rounds.part < 1 && (
                      <Pressable hitSlop={8} onPress={stopRounds} accessibilityRole="button" style={[styles.stop, { backgroundColor: c.surface2 }]}>
                        <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }} allowFontScaling={false}>{rounds.trips.length ? 'Suche beenden' : 'Abbrechen'}</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              </View>
            ))}
            {back && (
              <View style={[styles.noteCard, styles.backCard, { backgroundColor: c.surface }, pc && { width: 420 }, shadow]}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} allowFontScaling={false}>{back.text}</Text>
                  {/* Gleich hoch, ob noch gesucht wird oder nicht */}
                  <View style={{ height: 44, justifyContent: 'center' }}>
                  {!back.other && (
                    <Text style={{ fontSize: 15, color: c.muted }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} allowFontScaling={false}>
                      {back.other === null ? 'Kein anderer Rückweg ohne großen Umweg' : 'Anderer Rückweg wird gesucht …'}
                    </Text>
                  )}
                  {back.other && <Button variant="secondary" fixed title={`Anderer Rückweg (${extraWay(back.other.extra)})`} style={{ alignSelf: 'flex-start' }} onPress={takeOtherWay} />}
                  </View>
                </View>
                <Pressable hitSlop={10} onPress={() => setBack(null)} accessibilityLabel="Hinweis schließen">
                  <X size={20} color={c.text} />
                </Pressable>
              </View>
            )}
            {error && <MapHint danger text={error} />}
          </View>
        )}
        {pin && (
          <View onLayout={(e) => setPinH(Math.round(e.nativeEvent.layout.height))} style={[styles.panel, { backgroundColor: c.surface }, shadow, pc && { right: undefined, width: 420, borderRadius: radius.l }]}>
            <View style={{ height: 48, paddingLeft: 4, justifyContent: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 34 }}>
                <Text style={{ flexShrink: 1, fontSize: 17, lineHeight: 24, fontWeight: '700', color: c.text }} numberOfLines={1} allowFontScaling={false}>{pinIsStart && pin.title === 'Wegpunkt' ? 'Startpunkt' : pin.title}</Text>
                {!pinIsStart && (points.length === 0 || pin.me) && (
                  <Text style={{ flexShrink: 0, fontSize: 17, color: c.muted }} numberOfLines={1} allowFontScaling={false}>
                    {pin.me ? `${shortKm(flatDist(pin.me, pin.p))} von dir` : pin.me === null ? 'Kein Standort' : 'Standort wird bestimmt …'}
                  </Text>
                )}
              </View>
              <Text style={{ fontSize: 17, lineHeight: 24, color: c.muted }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} allowFontScaling={false}>{pinInfo}</Text>
              <Pressable hitSlop={10} onPress={closePin} accessibilityLabel="Markierung entfernen" style={{ position: 'absolute', top: 0, right: 2 }}>
                <X size={24} color={c.text} />
              </Pressable>
            </View>
            {/* Der erste Punkt ist immer der Start, dort gibt es nichts auszuwählen */}
            {pinIsStart ? quick : <View style={styles.tools}>{pinModes.map(modeChoice)}</View>}
            {pinIsStart ? null : goal && points.length === 0 ? (
              <View style={styles.tools}>
                <Button fixed big variant="secondary" title="Anderer Start" style={styles.half} onPress={() => { setPin(null); setPreview(null); }} />
              </View>
            ) : (
              <View style={styles.tools}>
                <Choice label="Wegen folgen" on={pin.follow} onPress={() => setPin((x) => x && { ...x, follow: true })} />
                <Choice label="Gerade Linie" on={!pin.follow} onPress={() => setPin((x) => x && { ...x, follow: false })} />
              </View>
            )}
            {!pc && tools}
            {pinIsStart && search}
            <View style={styles.tools}>
              <Button fixed big icon={Plus} title={pinIsStart ? 'Als Start setzen' : 'Zur Tour hinzufügen'} disabled={pinWaits} style={styles.half} onPress={() => addPin()} />
            </View>
          </View>
        )}
        {/* Beim Setzen eines Punkts steht dessen Fenster an derselben Stelle */}
        {!pc && !pin && (steepView ? steepPanel : points.length > 1 ? (
          <PlanSheet
            values={values}
            sections={details}
            open={profileOpen}
            onOpen={setProfileOpen}
            onHeight={setPanelH}
            maxHeight={mapSize.height - top - MAP_BUTTON - 8 - FLOAT_GAP}
          >
            {tools}
            {search}
            {finish}
          </PlanSheet>
        ) : (
          <View onLayout={(e) => setPanelH(Math.round(e.nativeEvent.layout.height))} style={[styles.panel, { backgroundColor: c.surface }, shadow]}>
            {intro}
            {quick}
            {tools}
            {search}
            {finish}
          </View>
        ))}
        {busy && (
          <View style={[styles.busy, { top, backgroundColor: c.surface }, shadow]}>
            <ActivityIndicator color={c.accent} />
          </View>
        )}
      </View>

      {/* PC-Ansicht: Seitenleiste neben der Karte */}
      {pc && (
        <View style={[styles.side, { backgroundColor: c.surface }, shadow]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>{mapButtons}</View>
          {points.length > 1 ? <ScrollView style={styles.sideList} contentContainerStyle={{ paddingRight: 16 - SCROLLBAR }}>{values}{details}</ScrollView> : intro}
          {points.length < 2 && quick}
          {tools}
          {search}
          {finish}
        </View>
      )}
      </View>

      <OptionSheet
        visible={menu}
        title={name || 'Tour planen'}
        value=""
        options={[
          ...(planId ? [{ id: 'rename', label: 'Umbenennen', icon: <Pencil size={22} color={c.text} /> }] : []),
          { id: 'rate', label: rating ? `Bewertung: ${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}` : 'Bewerten', icon: <Star size={22} color="#F08C00" fill={rating ? '#F08C00' : 'transparent'} /> },
          { id: 'follow', label: follow ? 'Neue Punkte mit gerader Linie' : 'Neue Punkte folgen Wegen', icon: <RouteIcon size={22} color={c.text} /> },
          ...(points.length > 1 && straightKeys.size > 0 ? [{ id: 'allFollow', label: 'Ganze Route Wegen folgen lassen', icon: <RouteIcon size={22} color={c.text} /> }] : []),
          ...(points.length > 1 && route?.routed ? [{ id: 'allStraight', label: 'Ganze Route als gerade Linien', icon: <RouteIcon size={22} color={c.text} /> }] : []),
          { id: 'peaks', label: 'Gipfel hinzufügen', icon: <Mountain size={22} color={c.text} /> },
          { id: 'round', label: 'Rundtour vorschlagen', icon: <Repeat size={22} color={c.text} /> },
          ...(planId ? [done ? { id: 'open', label: 'Als offen markieren', icon: <CalendarX size={22} color={c.text} /> } : { id: 'done', label: 'Als gemacht markieren', icon: <CalendarCheck size={22} color={c.text} /> }] : []),
          { id: 'list', label: 'Wegpunkte als Liste', icon: <List size={22} color={c.text} /> },
          { id: 'mine', label: showMine ? 'Meine Touren ausblenden' : 'Meine Touren einblenden', icon: showMine ? <EyeOff size={22} color={c.text} /> : <Eye size={22} color={c.text} /> },
          ...(route && !IS_WEB ? [{ id: 'offline', label: 'Karte offline speichern', icon: <CloudDownload size={22} color={c.text} /> }] : []),
          ...(planId && route ? [{ id: 'copy', label: 'Als neue Planung speichern', icon: <Copy size={22} color={c.text} /> }] : []),
          ...(route ? [{ id: 'gpx', label: IS_WEB ? 'GPX speichern' : 'GPX teilen', icon: <Share2 size={22} color={c.text} /> }] : []),
          ...(planId ? [{ id: 'delete', label: 'Löschen', icon: <Trash size={22} color={c.danger} /> }] : []),
        ]}
        onSelect={(id) => {
          setTimeout(() => {
            if (id === 'rename') rename();
            if (id === 'rate') setRateOpen(true);
            if (id === 'follow') setFollow((v) => !v);
            if (id === 'allFollow') setAllStraight(false);
            if (id === 'allStraight') setAllStraight(true);
            if (id === 'round') openRounds();
            if (id === 'peaks') choosePeaks();
            if (id === 'done' || id === 'open') markDone(id === 'done');
            if (id === 'list') setListOpen(true);
            if (id === 'mine') toggleMine();
            if (id === 'offline') saveOffline();
            if (id === 'copy') saveAsNew();
            if (id === 'gpx') save((nid) => sharePlanGpx(nid));
            if (id === 'delete') confirmDelete();
          }, 350);
        }}
        onClose={() => setMenu(false)}
      />

      <OptionSheet
        visible={rateOpen}
        title="Bewertung"
        value={rating ? String(rating) : '0'}
        options={[5, 4, 3, 2, 1].map((n) => ({ id: String(n), label: `${'★'.repeat(n)}${'☆'.repeat(5 - n)}` })).concat([{ id: '0', label: 'Keine Bewertung' }])}
        onSelect={(id) => {
          const n = Number(id) || null;
          setRating(n);
          if (planId) setPlanRating(planId, n);
        }}
        onClose={() => setRateOpen(false)}
      />

      <RoundTripSheet
        visible={roundOpen}
        starts={roundStarts}
        start={roundStart}
        onStart={setRoundFrom}
        // Zwei Fenster gleichzeitig gehen auf dem iPhone nicht, das nächste öffnet erst nach dem Schließen
        onPlace={() => { setRoundOpen(false); setTimeout(() => setRoundSearch(true), 350); }}
        onMap={() => { setRoundOpen(false); setRoundTap(true); }}
        bike={kind.kind === 'rad'}
        sports={sports}
        sport={sport}
        replaces={points.length > 1}
        onSport={(s) => { setSport(s); setDirty(true); }}
        onSearch={findRounds}
        onClose={() => setRoundOpen(false)}
      />

      <PlaceSheet
        visible={searchOpen}
        title="Ort oder Gipfel suchen"
        near={view?.center ?? center}
        quick={home ? [{ key: 'zuhause', icon: House, name: 'Zuhause', detail: home.name, onPress: () => pick(homePlace(home), false) }] : []}
        recent={recent}
        onClearRecent={() => { setRecent([]); setSetting('planRecentPlaces', '[]'); }}
        onHere={async () => {
          setSearchOpen(false);
          const me = await waiting(locateMe());
          if (!me) return Alert.alert('Standort nicht verfügbar', NO_LOCATION);
          cameraRef.current?.flyTo({ center: me, zoom: Math.max(view?.zoom ?? 14, 14), duration: 600 });
          openPin(me, null, 'Mein Standort');
        }}
        onPick={(p) => pick(p)}
        onClose={() => setSearchOpen(false)}
      />

      <PlaceSheet
        visible={roundSearch}
        title="Start der Rundtour"
        near={view?.center ?? center}
        recent={recent}
        onPick={(p) => { setRoundSearch(false); setTimeout(() => chooseRoundPlace(p.name, [p.lon, p.lat]), 350); }}
        onClose={() => setRoundSearch(false)}
      />

      <PointList
        peaks={pointPeaks}
        visible={listOpen}
        points={points}
        loop={loop}
        label={marker}
        onClose={() => setListOpen(false)}
        onMove={(i, dir) => change((list) => {
          const j = i + dir;
          if (j < 0 || j >= list.length) return list;
          const next = [...list];
          [next[i], next[j]] = [next[j], next[i]];
          return next;
        })}
        onDelete={(i) => change((list) => list.filter((_, k) => k !== i))}
        onShow={(i) => { setListOpen(false); cameraRef.current?.flyTo({ center: points[i], zoom: Math.max(view?.zoom ?? 14, 14), duration: 500 }); }}
      />

      <NameDialog
        visible={!!nameDialog}
        title={nameDialog?.title ?? ''}
        initial={nameDialog?.preset ?? ''}
        onCancel={() => setNameDialog(null)}
        onDone={(n) => { const d = nameDialog; setNameDialog(null); d?.onDone(n); }}
      />
    </View>
  );
}

/** Auswahl im Fenster eines neuen Punkts: eine von mehreren */
function Choice({ label, on, onPress, disabled }: { label: string; on: boolean; onPress: () => void; disabled?: boolean }) {
  const c = useColors();
  return (
    <Pressable
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: on, disabled }}
      onPress={onPress}
      style={[styles.half, styles.choice, { backgroundColor: on ? c.accentSoft : c.surface2, opacity: disabled ? 0.4 : 1 }]}
    >
      <Text style={{ flexShrink: 1, fontSize: 17, fontWeight: '600', color: on ? c.accentText : c.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} allowFontScaling={false}>{label}</Text>
    </Pressable>
  );
}

/** Knopf in der Leiste unter der Karte: Symbol, darunter die Beschriftung */
function Tool({ icon: Icon, label, onPress, disabled, active }: { icon: typeof Undo2; label: string; onPress: () => void; disabled?: boolean; /** eingeschaltet, nochmal tippen schaltet aus */ active?: boolean }) {
  const c = useColors();
  const fg = active ? c.accentText : c.text;
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: active }}
      style={({ pressed }) => [styles.tool, { backgroundColor: active ? c.accentSoft : c.surface2, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}
    >
      <Icon size={20} color={fg} />
      <Text style={{ fontSize: 13, lineHeight: 17, fontWeight: '600', color: fg }} numberOfLines={1} allowFontScaling={false}>{label}</Text>
    </Pressable>
  );
}

/** Alle Wegpunkte als Liste: Reihenfolge ändern, löschen, auf der Karte zeigen */
function PointList({
  visible, points, peaks, loop, label, onClose, onMove, onDelete, onShow,
}: {
  visible: boolean; points: LngLat[]; peaks: (Peak | null)[]; loop: boolean; label: (i: number) => string; onClose: () => void;
  onMove: (i: number, dir: -1 | 1) => void; onDelete: (i: number) => void; onShow: (i: number) => void;
}) {
  const c = useColors();
  const count = loop ? points.length - 1 : points.length;
  return (
    <BottomSheet visible={visible} title="Wegpunkte" onClose={onClose}>
      {count === 0 && <Text style={{ fontSize: 15, color: c.muted }}>Noch keine Punkte gesetzt.</Text>}
      {points.slice(0, count).map((p, i) => (
        <View key={`${i}-${p[0]}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }}>
          <View style={{ width: 30, alignItems: 'center' }}>
            {peaks[i] && label(i) === peaks[i].name ? <PeakPin /> : (
              <View style={[styles.wp, { backgroundColor: i === 0 ? POINT.start : label(i) === 'B' ? POINT.end : POINT.via }]}>
                <Text style={styles.wpText}>{label(i)}</Text>
              </View>
            )}
          </View>
          <Pressable style={{ flex: 1 }} onPress={() => onShow(i)}>
            <Text style={{ fontSize: 17, color: c.text }}>{[i === 0 ? 'Start' : label(i) === 'B' ? 'Ziel' : !peaks[i] && `Punkt ${label(i)}`, peaks[i]?.name].filter(Boolean).join(': ')}</Text>
            <Text style={{ fontSize: 13, color: c.muted }}>{peaks[i]?.ele != null ? meters(peaks[i].ele) : `${p[1].toFixed(5)}, ${p[0].toFixed(5)}`} · auf Karte zeigen</Text>
          </Pressable>
          <Pressable hitSlop={6} disabled={i === 0} onPress={() => onMove(i, -1)} style={{ opacity: i === 0 ? 0.3 : 1 }}>
            <ChevronUp size={20} color={c.text} />
          </Pressable>
          <Pressable hitSlop={6} disabled={i >= count - 1} onPress={() => onMove(i, 1)} style={{ opacity: i >= count - 1 ? 0.3 : 1 }}>
            <ChevronDown size={20} color={c.text} />
          </Pressable>
          <Pressable hitSlop={6} onPress={() => onDelete(i)}>
            <Trash size={20} color={c.danger} />
          </Pressable>
        </View>
      ))}
    </BottomSheet>
  );
}

/** Vorgegebene Gipfel, für die noch der Start fehlt */
const peaksGoal = (peaks: Peak[]) => ({ p: [peaks[0].lon, peaks[0].lat] as LngLat, title: peaks.length > 1 ? `den ${peaks.length} Gipfeln` : peaks[0].name, peaks });

/** Gipfel an dieser Stelle (bis 35 m daneben) */
function peakAt([lon, lat]: LngLat): Peak | null {
  const dLat = 35 / 110_574;
  const dLon = 35 / (111_320 * Math.cos((lat * Math.PI) / 180));
  return peaksInBounds([lon - dLon, lat - dLat, lon + dLon, lat + dLat], 1)[0] ?? null;
}

/** „10,2 km · ↗ 190 m · ▲ 2“ */
const roundText = ({ route, peaks }: Pick<RoundTrip, 'route' | 'peaks'>) => [kmExact(route.distance), `↗ ${meters(route.ascent)}`, peaks > 0 && `▲ ${peaks}`].filter(Boolean).join(' · ');

/** Kurze Strecken in Metern, sonst Kilometer */
const shortKm = (m: number) => (m < 1000 ? `${Math.round(m)} m` : km(m));

/** Zeit für „Zeit (Ø 8:18)“: ohne Einheit, wenn sie dieselbe ist wie bei der eigenen Zeit darüber */
function shortTime(seconds: number, own: number) {
  const [value, unit] = duration(seconds).split(' ');
  return duration(own).endsWith(unit) ? value : `${value} ${unit}`;
}

/** „+0,4 km“ oder „gleich lang“ */
const extraWay = (m: number) => (Math.abs(m) < 50 ? 'gleich lang' : `${m > 0 ? '+' : '−'}${shortKm(Math.abs(m))}`);

/** true, sobald etwas länger als eine halbe Sekunde läuft (kein Flackern bei schnellen Aktionen) */
function useSlow(active: boolean) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) return setSlow(false);
    const t = setTimeout(() => setSlow(true), 500);
    return () => clearTimeout(t);
  }, [active]);
  return active && slow;
}

/** Abschnitte der Route zum Zeichnen: die, die Wegen folgen (routed), die geraden oder alle (null) */
function partsFeature(route: RouteResult | Pick<RouteDraft, 'parts'>, routed: boolean | null): GeoJSON.Feature {
  const parts = route.parts ?? ('line' in route ? [{ line: route.line, routed: route.routed }] : []);
  const lines = parts.filter((x) => (routed == null || x.routed === routed) && x.line.length > 1).map((x) => x.line.map((q) => [q[0], q[1]]));
  return { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: lines } };
}

const styles = StyleSheet.create({
  // Innenabstand wie beim Fenster der fertigen Route (PlanSheet), damit die Leiste unten immer an derselben Stelle steht
  panel: { ...floatPanel, padding: 10, paddingTop: 13, gap: 10 },
  sideList: { flexShrink: 1, flexGrow: 0, marginRight: -16 },
  peakRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 4 },
  // Alle Knöpfe im Fenster eines neuen Punkts: gleich hoch, zwei je Zeile gleich breit
  half: { flexGrow: 1, flexShrink: 1, flexBasis: 0, height: 44, minHeight: 44, paddingVertical: 0, paddingHorizontal: 6 },
  tools: { flexDirection: 'row', gap: 8 },
  choice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  tool: { flexGrow: 1, flexShrink: 1, flexBasis: 0, alignItems: 'center', justifyContent: 'center', gap: 2, height: 52, borderRadius: radius.m },
  noteCard: { alignSelf: 'center', width: '100%', borderRadius: radius.l },
  backCard: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  roundRow: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 34 },
  stop: { height: 30, justifyContent: 'center', paddingHorizontal: 12, borderRadius: radius.pill },
  folded: { alignSelf: 'center', paddingHorizontal: 18, borderRadius: radius.l },
  foldedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 32, paddingBottom: 6 },
  movingPeak: { borderRadius: 18, borderWidth: 3, borderColor: '#FFD43B' },
  cursorDot: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#2F6FDE', borderWidth: 3, borderColor: '#fff' },
  wp: { minWidth: 26, height: 26, borderRadius: 13, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  wpText: { color: POINT.text, fontWeight: '800', fontSize: 13 },
  notes: { position: 'absolute', left: FLOAT_GAP, right: FLOAT_GAP, gap: 8 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 44, borderRadius: 22, paddingHorizontal: 14 },
  side: { width: SIDE_WIDTH, padding: 16, gap: 14 },
  busy: { position: 'absolute', alignSelf: 'center', padding: 10, borderRadius: 20 },
});
