import { Camera, type CameraRef, GeoJSONSource, Layer, Map, Marker as MapMarker, OfflineManager, UserLocation } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ArrowLeftRight, ChevronDown, ChevronUp, Clock, CloudDownload, Copy, Ellipsis, Eye, EyeOff, List, Redo2, Route as RouteIcon, Expand, LocateFixed, MapPin, Mountain, Navigation, Pencil, Plus, Repeat, Save, Search, Share2, Star, Trash, TrendingUp, Undo2, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapRoundButton, MapTypeButton } from '@/components/MapTypeButton';
import { GradeLegend } from '@/components/GradeLegend';
import { WayBar } from '@/components/WayBar';
import { ProfileChart } from '@/components/ProfileChart';
import { SportPicker } from '@/components/SportPicker';
import { Button, ValueGrid } from '@/components/ui';
import { deletePlan, getLastSport, getPlan, getSetting, getSport, listSports, listTours, renamePlan, sportWord, savePlan, setPlanRating, setSetting } from '@/lib/db';
import { duration, km, meters, kmExact } from '@/lib/format';
import { gradeColors, haversine, type ProfilePoint } from '@/lib/geo';
import { sharePlanGpx } from '@/lib/importExport';
import { peaksInBounds } from '@/lib/peaks';
import { offlinePeaks, type Place, searchPlaces } from '@/lib/placeSearch';
import { brouterProfile, type LngLat, mixedRoute, type RouteResult, routeFromLine, type RoutePoint, straightRoute, WAY_KINDS, type WayMix } from '@/lib/routing';
import { radius, shadow, useColors } from '@/theme/colors';
import { MAP_TYPES, useMapType } from '@/theme/map';
import { OptionSheet } from '@/components/OptionSheet';
import { NameDialog } from '@/components/NameDialog';
import { getDefault } from '@/lib/defaults';
import { IS_WEB, NO_LOCATION, usePcLayout } from '@/lib/platform';
import { useAppActive } from '@/lib/useAppActive';

const FALLBACK: LngLat = [10.3, 47.55];
const FIT = { top: 80, bottom: 60, left: 50, right: 70 };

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

/** Zuletzt gesuchte Orte (höchstens 6) */
function recentPlaces(): Place[] {
  try {
    const v = JSON.parse(getSetting('planRecentPlaces') ?? '[]');
    return Array.isArray(v) ? (v as Place[]).slice(0, 6) : [];
  } catch {
    return [];
  }
}

/** Aktueller Standort: zuerst der zuletzt bekannte, sonst kurz neu bestimmen (höchstens 5 s) */
async function currentPosition(): Promise<LngLat | null> {
  try {
    let perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const last = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60_000 });
    if (last) return [last.coords.longitude, last.coords.latitude];
    const now = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((r) => setTimeout(() => r(null), 5000)),
    ]);
    return now ? [now.coords.longitude, now.coords.latitude] : null;
  } catch {
    return null;
  }
}

/** Tour planen: Punkte auf die Karte tippen, die App sucht den Weg dazwischen */
export default function PlanEditor() {
  const pc = usePcLayout();
  const appActive = useAppActive();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { mapStyle } = useMapType('planen');
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  // aus dem Aufzeichnen-Bildschirm geöffnet („Route anpassen“): Speichern führt zurück
  const fromRecording = from === 'aufzeichnen';
  const existing = useMemo(() => (id && id !== 'neu' ? getPlan(Number(id)) : null), [id]);
  const sports = useMemo(() => listSports(), []);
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
  const [pin, setPin] = useState<{ p: LngLat; at: number | null; title: string; follow: boolean; away: number | null; me?: LngLat | null } | null>(null);
  const [pinMode, setPinMode] = useState<'ende' | 'zwischen'>(() => (getSetting('planPinMode') === 'zwischen' ? 'zwischen' : 'ende'));
  const [recent, setRecent] = useState<Place[]>(recentPlaces);
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [center, setCenter] = useState<LngLat | null>(null);
  const [rating, setRating] = useState<number | null>(existing?.rating ?? null);
  // Punkt, der gerade verschoben wird (nächstes Tippen auf die Karte setzt ihn neu)
  const [moving, setMoving] = useState<number | null>(null);
  // Stelle im Höhenprofil, die auf der Karte markiert wird
  const [cursor, setCursor] = useState<number | null>(null);
  // Vorhandene Planung: gespeicherte Linie zeigen, erst nach einer Änderung neu berechnen
  const keepStored = useRef(!!existing);
  // Rückgängig / Wiederholen: frühere und rückgängig gemachte Stände der Punkteliste
  const undoStack = useRef<LngLat[][]>([]);
  const redoStack = useRef<LngLat[][]>([]);
  const pointsRef = useRef(points);
  pointsRef.current = points;
  const [, setHist] = useState(0);
  const [menu, setMenu] = useState(false);
  const [rateOpen, setRateOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  // Höhenprofil und Details: ausgeblendet (spart Platz), Zeit/Distanz/Auf-/Abstieg stehen immer da, Knopf blendet das Diagramm ein
  const [profileOpen, setProfileOpen] = useState(pc);
  // Höhe des Höhenprofils: zuletzt eingestellte Höhe bleibt, sonst 72
  const chartH = Number(getSetting('planChartH')) || 72;
  const [showMine, setShowMine] = useState(getSetting('planShowMine') === '1');
  const [nameDialog, setNameDialog] = useState<null | { title: string; preset: string; onDone: (n: string) => void }>(null);
  const cameraRef = useRef<CameraRef>(null);
  // Sichtbarer Ausschnitt, für Gipfelnamen und die Suche nach nahen Treffern
  const [view, setView] = useState<{ center: LngLat; zoom: number; bounds: [number, number, number, number] } | null>(null);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [results, setResults] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [target, setTarget] = useState<Place | null>(null);
  // Tippen auf einen Wegpunkt soll keinen neuen Punkt setzen: kurz warten, ob ein Wegpunkt getroffen wurde
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markerHit = useRef(0);

  // Startansicht: vorhandene Planung, sonst aktueller Standort, sonst Start der letzten Tour
  useEffect(() => {
    if (existing) return;
    (async () => {
      // Am PC nicht auf die Standortfrage des Browsers warten
      const pos = await (IS_WEB ? Promise.race([currentPosition(), new Promise<null>((r) => setTimeout(() => r(null), 2500))]) : currentPosition());
      if (pos) return setCenter(pos);
      const t = listTours()[0];
      const first = t?.line ? (JSON.parse(t.line)[0] as LngLat) : null;
      setCenter(first ?? FALLBACK);
    })();
  }, [existing]);

  const sp = getSport(sport);
  const kind = brouterProfile(sp?.icon, sp?.name);

  // Suche: Gipfel sofort aus der eingebauten Liste, Orte etwas verzögert über Photon
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSearchError(null);
      setSearching(false);
      return;
    }
    const near = view?.center ?? center;
    const peaks = offlinePeaks(q, near);
    setResults(peaks);
    const ctrl = new AbortController();
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const places = await searchPlaces(q, near, ctrl.signal);
        const seen = new Set(peaks.map((p) => `${p.name}|${p.lat.toFixed(2)}|${p.lon.toFixed(2)}`));
        setResults([...peaks, ...places.filter((p) => !seen.has(`${p.name}|${p.lat.toFixed(2)}|${p.lon.toFixed(2)}`))]);
        setSearchError(null);
      } catch {
        if (!ctrl.signal.aborted) setSearchError('Orte brauchen Internet. Gipfel werden trotzdem gefunden.');
      } finally {
        if (!ctrl.signal.aborted) setSearching(false);
      }
    }, 400);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  // Gipfelnamen auf der Karte, sobald weit genug hineingezoomt ist
  const peakData = useMemo(() => {
    if (!view || view.zoom < 10.5) return null;
    const list = peaksInBounds(view.bounds, view.zoom < 12 ? 60 : 200);
    return {
      type: 'FeatureCollection' as const,
      features: list.map((p) => ({
        type: 'Feature' as const,
        properties: { label: p.ele != null ? `${p.name}\n${Math.round(p.ele)} m` : p.name },
        geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] },
      })),
    };
  }, [view]);

  function pick(p: Place) {
    Keyboard.dismiss();
    setSearchOpen(false);
    setTarget(p);
    const next = [p, ...recent.filter((x) => x.key !== p.key)].slice(0, 6);
    setRecent(next);
    setSetting('planRecentPlaces', JSON.stringify(next));
    if (p.bbox && (p.bbox[2] - p.bbox[0] > 0.01 || p.bbox[3] - p.bbox[1] > 0.01)) {
      cameraRef.current?.fitBounds(p.bbox, { padding: FIT, duration: 800 });
    } else {
      cameraRef.current?.flyTo({ center: [p.lon, p.lat], zoom: p.peak ? 14 : 15, duration: 800 });
    }
  }

  function addTarget() {
    if (!target) return;
    markerHit.current = Date.now();
    if (pending.current) {
      clearTimeout(pending.current);
      pending.current = null;
    }
    openPin([target.lon, target.lat], null, target.name);
    setTarget(null);
  }

  /** Markierung an der getippten Stelle zeigen (noch kein Wegpunkt) */
  function openPin(p: LngLat, at: number | null, title?: string) {
    setPin({ p, at, title: title ?? (points.length <= 1 ? 'Ziel' : 'Wegpunkt'), follow, away: null });
    // Entfernung vom Standort, wie bei Komoot; der Standort dient beim ersten Punkt als Start
    currentPosition().then((me) => {
      if (me) setPin((x) => (x && x.p === p ? { ...x, away: flatDist(me, p), me } : x));
    });
  }

  /** Markierung als Wegpunkt übernehmen: ans Ende oder als Zwischenstopp */
  function addPin(asStart = false) {
    if (!pin) return;
    const { p, at, me } = pin;
    const straightNew = !pin.follow;
    if (points.length === 0 && !asStart && me && flatDist(me, p) > 30) {
      // Erster Punkt: wie bei Komoot ist der Standort der Start, der Punkt das Ziel – der Weg erscheint sofort
      change(() => [me, p], straightNew);
    } else if (points.length < 2 || pinMode === 'ende') {
      // Rundtour: „Ans Ende“ heißt vor das Ziel (das auf dem Start liegt)
      change((list) => (loop ? [...list.slice(0, -1), p, list[list.length - 1]] : [...list, p]), straightNew);
    } else {
      const pos = at ?? cheapestInsert(p);
      change((list) => [...list.slice(0, pos), p, ...list.slice(pos)], straightNew);
    }
    setPin(null);
  }

  /** Aktuellen Standort als Start (A) setzen; vorhandene Punkte bleiben dahinter */
  async function startHere() {
    const pos = await currentPosition();
    if (!pos) return Alert.alert('Standort nicht verfügbar', NO_LOCATION);
    change((list) => [pos, ...list]);
    if (points.length === 0) cameraRef.current?.flyTo({ center: pos, zoom: Math.max(view?.zoom ?? 14, 14), duration: 600 });
  }

  async function locate() {
    const pos = await currentPosition();
    if (pos) cameraRef.current?.flyTo({ center: pos, zoom: Math.max(view?.zoom ?? 13, 13), duration: 600 });
    else Alert.alert('Standort nicht verfügbar', NO_LOCATION);
  }

  // Route neu berechnen, sobald sich Punkte, Sportart oder „Wegen folgen“ ändern
  useEffect(() => {
    if (keepStored.current && existing) {
      keepStored.current = false;
      const line = JSON.parse(existing.line) as RoutePoint[];
      const r = routeFromLine(line, kind.kind);
      setRoute({ ...r, distance: existing.distance, ascent: existing.ascent, descent: existing.descent, duration: existing.duration, routed: existing.routed === 1 });
      return;
    }
    setCursor(null);
    if (points.length < 2) {
      setRoute(null);
      setError(null);
      return;
    }
    const straight = points.map((_, i) => i > 0 && straightKeys.has(segKey(points, i)));
    if (straight.slice(1).every(Boolean)) {
      const r = straightRoute(points, kind.kind);
      setRoute({ ...r, parts: [{ line: r.line, routed: false }] });
      setError(null);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await mixedRoute(points, straight, kind.profile, kind.kind, ctrl.signal);
        setRoute(r);
        setError(r.failed ? 'Kein Weg gefunden oder keine Verbindung. Gerade Linien werden gezeigt.' : null);
      } catch (e) {
        if (ctrl.signal.aborted) return;
        setRoute(straightRoute(points, kind.kind));
        setError('Kein Weg gefunden oder keine Verbindung. Gerade Linien werden gezeigt.');
        console.log('BRouter', String(e));
      } finally {
        if (!ctrl.signal.aborted) setBusy(false);
      }
    }, 350);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [points, straightKeys, kind.profile, kind.kind]);

  const bbox = useMemo<[number, number, number, number] | null>(() => {
    const src = route?.line ?? points;
    if (src.length === 0) return null;
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const p of src) {
      w = Math.min(w, p[0]); e = Math.max(e, p[0]); s = Math.min(s, p[1]); n = Math.max(n, p[1]);
    }
    return [w, s, e, n];
  }, [route, points]);

  const profile = useMemo(() => {
    if (!route || !route.routed) return [];
    let d = 0;
    return route.line.map((p, i) => {
      if (i > 0) d += haversine(route.line[i - 1][1], route.line[i - 1][0], p[1], p[0]);
      return { x: d, y: p[2] ?? null };
    });
  }, [route]);

  const eleRange = useMemo(() => {
    const ys = profile.map((q) => q.y).filter((y): y is number => y != null);
    return ys.length ? { min: Math.min(...ys), max: Math.max(...ys) } : null;
  }, [profile]);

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
    pointsRef.current = next;
    setPoints(next);
    setDirty(true);
    setHist((h) => h + 1);
  }

  function undo() {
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
    if (!next) return;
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

  function addPoint(raw: LngLat) {
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => {
      pending.current = null;
      if (Date.now() - markerHit.current < 600) return;
      const mpp = metersPerPx(raw[1], view?.zoom ?? 13);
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
      const at = insertIndex(raw, mpp * 22);
      if (at != null) setPinMode('zwischen');
      openPin(p, at);
    }, 250);
  }

  /** Stelle in der Runde, an der ein neuer Punkt den kleinsten Umweg macht */
  function cheapestInsert(p: LngLat): number {
    let best = points.length - 1;
    let bestCost = Infinity;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const cost = flatDist(a, p) + flatDist(p, b) - flatDist(a, b);
      if (cost < bestCost) {
        bestCost = cost;
        best = i + 1;
      }
    }
    return best;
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
    if (!route || points.length < 2) return null;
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
    if (pending.current) {
      clearTimeout(pending.current);
      pending.current = null;
    }
    const isLoop = points.length > 2 && flatDist(points[0], points[points.length - 1]) < 30;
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
    if (i === 0 && points.length >= 2 && !isLoop) buttons.splice(1, 0, { text: 'Auch als Ziel (Rundtour)', onPress: roundTrip });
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
          const pos = await currentPosition();
          if (!pos) return;
          change((list) => list.map((q, k) => (k === 0 || (isLoop && k === list.length - 1) ? pos : q)));
        },
      });
    buttons.push({ text: 'Abbrechen', style: 'cancel' });
    Alert.alert(`Punkt ${marker(i)}`, undefined, buttons);
  }

  function roundTrip() {
    if (points.length < 2) return;
    change((list) => [...list, list[0]]);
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
  function save(then?: (id: number) => void) {
    if (!route || points.length < 2) return;
    const doSave = (n: string, asNew: boolean) => {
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
    Alert.alert('Änderungen speichern', undefined, [
      { text: `„${name}“ aktualisieren`, onPress: () => doSave(name, false) },
      { text: 'Als neue Planung speichern', onPress: () => askName('Name der neuen Planung', `${name} (2)`) },
      { text: 'Abbrechen', style: 'cancel' },
    ]);
  }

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
      await OfflineManager.createPack(
        {
          mapStyle: styleUrl,
          bounds: [bbox[0] - pad, bbox[1] - pad, bbox[2] + pad, bbox[3] + pad],
          minZoom: 10,
          maxZoom: 15,
          metadata: { name: `Tour: ${name || 'Planung'}`, style: typeof mapStyle === 'string' ? 'Kartentyp der Planung' : 'Standard' },
        },
        () => {},
        (_p, err) => Alert.alert('Download-Fehler', err.message),
      );
      Alert.alert('Offline-Karte wird geladen', 'Den Fortschritt siehst du unter Einstellungen → Karten → Offline-Karten verwalten.');
    } catch (e) {
      Alert.alert('Offline-Karte nicht möglich', String(e));
    }
  }

  function toggleMine() {
    setShowMine((v) => {
      setSetting('planShowMine', v ? '0' : '1');
      return !v;
    });
  }

  function confirmDelete() {
    if (!planId) return;
    Alert.alert('Planung löschen?', undefined, [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Löschen', style: 'destructive', onPress: () => { deletePlan(planId); router.back(); } },
    ]);
  }


  function backToRecording(nid: number) {
    setSetting('guideTour', `p:${nid}`);
    setSetting('guideBack', '');
    router.back();
  }

  function follow_() {
    save((nid) => {
      setSetting('guideTour', `p:${nid}`);
      router.navigate('/');
    });
  }

  const loop = points.length > 2 && flatDist(points[0], points[points.length - 1]) < 30;
  const marker = (i: number) => (i === 0 ? 'A' : i === points.length - 1 && points.length > 1 ? (loop ? 'A' : 'B') : String(i + 1));

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: name || 'Tour planen',
          headerRight: () => (
            <Pressable hitSlop={10} onPress={() => setMenu(true)} accessibilityLabel="Mehr">
              <Ellipsis size={24} color={c.text} />
            </Pressable>
          ),
        }}
      />
      <View style={{ flex: 1, flexDirection: pc ? 'row' : 'column' }}>
      <View style={{ flex: 1 }}>
        {(existing || center) && appActive ? (
        <Map
          style={StyleSheet.absoluteFill}
          mapStyle={mapStyle}
          logo={false}
          compass
          compassHiddenFacingNorth={false}
          compassPosition={{ top: route && !IS_WEB ? 298 : bbox ? 242 : 186, right: 15 }} scaleBar scaleBarPosition={{ top: (route && !IS_WEB ? 298 : bbox ? 242 : 186) + 52, right: 15 }}
          onRegionDidChange={(e) => {
            const v = e.nativeEvent;
            setView({ center: v.center as LngLat, zoom: v.zoom, bounds: v.bounds as [number, number, number, number] });
          }}
          onLongPress={(e) => onLongPress(e.nativeEvent.lngLat as LngLat)}
          onPress={(e) => {
            if (searchOpen) {
              Keyboard.dismiss();
              setSearchOpen(false);
              return;
            }
            addPoint(e.nativeEvent.lngLat as LngLat);
          }}
        >
          {existing && bbox ? (
            <Camera ref={cameraRef} initialViewState={{ bounds: bbox, padding: FIT }} />
          ) : (
            <Camera ref={cameraRef} initialViewState={{ center: center ?? FALLBACK, zoom: 13 }} />
          )}
          <UserLocation />
          {peakData && (
            <GeoJSONSource id="gipfel" data={peakData}>
              <Layer id="gipfel-punkt" type="circle" paint={{ 'circle-radius': 4, 'circle-color': '#8A5A2B', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5 }} />
              <Layer
                id="gipfel-name"
                type="symbol"
                layout={{
                  'text-field': ['get', 'label'],
                  'text-font': ['Noto Sans Regular'],
                  'text-size': 12,
                  'text-offset': [0, 0.6],
                  'text-anchor': 'top',
                  'text-optional': true,
                }}
                paint={{ 'text-color': '#5A3A1B', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 }}
              />
            </GeoJSONSource>
          )}
          {mine && (
            <GeoJSONSource id="meine" data={mine}>
              <Layer id="meine-linien" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#7048E8', 'line-width': 2.5, 'line-opacity': 0.55 }} />
            </GeoJSONSource>
          )}
          {route && (
            <GeoJSONSource id="plan" data={partsFeature(route, true)}>
              <Layer id="plan-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 8 }} />
              <Layer id="plan-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.track, 'line-width': 5 }} />
            </GeoJSONSource>
          )}
          {route && (
            // Gerade Abschnitte (Wegen folgen aus) gestrichelt
            <GeoJSONSource id="plan-gerade" data={partsFeature(route, false)}>
              <Layer id="plan-gerade-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.8 }} />
              <Layer id="plan-gerade-line" type="line" layout={{ 'line-cap': 'butt', 'line-join': 'round' }} paint={{ 'line-color': c.track, 'line-width': 5, 'line-dasharray': [1.5, 1.2] }} />
            </GeoJSONSource>
          )}
          {pin && (
            <MapMarker id="markierung" lngLat={pin.p} anchor="bottom">
              <MapPin size={36} color="#E03131" fill="#E03131" strokeWidth={1.5} />
            </MapMarker>
          )}
          {points.map((p, i) =>
            loop && i === points.length - 1 ? null : (
            <MapMarker key={`${i}-${p[0]}-${p[1]}`} id={`wp${i}`} lngLat={p} onPress={() => pointMenu(i)}>
              {/* Unsichtbarer Rand: größere Fläche zum Antippen */}
              <View style={{ padding: 10 }}>
              <View
                style={[
                  styles.wp,
                  { backgroundColor: i === 0 ? c.accent : i === points.length - 1 ? '#E8642C' : '#2F6FDE' },
                  moving === i && { borderColor: '#FFD43B', borderWidth: 3, transform: [{ scale: 1.2 }] },
                ]}
              >
                <Text style={styles.wpText}>{marker(i)}</Text>
              </View>
              </View>
            </MapMarker>
            ),
          )}
          {cursor != null && route?.line[cursor] && (
            <MapMarker id="cursor" lngLat={[route.line[cursor][0], route.line[cursor][1]]}>
              <View style={styles.cursorDot} />
            </MapMarker>
          )}
          {target && (
            <MapMarker id="ziel" lngLat={[target.lon, target.lat]} anchor="bottom" onPress={addTarget}>
              <View style={{ alignItems: 'center' }}>
                <View style={[styles.targetLabel, { backgroundColor: c.surface }, shadow]}>
                  <Plus size={14} color={c.accent} />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: c.text }} numberOfLines={1}>
                    {target.name}
                  </Text>
                </View>
                <MapPin size={30} color="#E8642C" fill="#ffffff" />
              </View>
            </MapMarker>
          )}
        </Map>
        ) : (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', gap: 10 }]}>
            <ActivityIndicator color={c.accent} />
            <Text style={{ color: c.muted }}>Standort wird bestimmt …</Text>
          </View>
        )}
        <MapTypeButton scope="planen" style={{ position: 'absolute', top: 12, right: 12 }} />
        <MapRoundButton icon={LocateFixed} label="Mein Standort" style={{ position: 'absolute', top: 68, right: 12 }} onPress={locate} />
        {bbox && (
          <MapRoundButton
            icon={Expand}
            label="Ganze Tour zeigen"
            style={{ position: 'absolute', top: 124, right: 12 }}
            onPress={() => cameraRef.current?.fitBounds(bbox, { padding: FIT, duration: 500 })}
          />
        )}
        {route && !IS_WEB && (
          <MapRoundButton icon={CloudDownload} label="Karte offline speichern" style={{ position: 'absolute', top: 180, right: 12 }} onPress={saveOffline} />
        )}
        {/* Sportart als Knopf auf der Karte (spart die Zeile unten) */}
        <SportPicker
          sports={sports}
          value={sport}
          onChange={(s) => { setSport(s); setDirty(true); }}
          mapButton
          style={{ position: 'absolute', top: route && !IS_WEB ? 236 : bbox ? 180 : 124, right: 12 }}
        />
        <View style={[styles.searchWrap, pc && { right: undefined, width: 420 }]}>
          <View style={[styles.searchBox, { backgroundColor: c.surface }, shadow]}>
            <Search size={18} color={c.muted} />
            <TextInput
              value={query}
              onChangeText={(t) => {
                setQuery(t);
                setSearchOpen(true);
              }}
              onFocus={() => setSearchOpen(true)}
              placeholder="Ort oder Gipfel suchen"
              placeholderTextColor={c.muted}
              returnKeyType="search"
              autoCorrect={false}
              onSubmitEditing={() => results[0] && pick(results[0])}
              style={{ flex: 1, fontSize: 16, color: c.text, paddingVertical: 0 }}
            />
            {searching && <ActivityIndicator size="small" color={c.muted} />}
            {query.length > 0 && (
              <Pressable
                hitSlop={10}
                accessibilityLabel="Suche löschen"
                onPress={() => {
                  setQuery('');
                  setTarget(null);
                }}
              >
                <X size={18} color={c.muted} />
              </Pressable>
            )}
          </View>
          {searchOpen && query.trim().length < 2 && (
            // Wie bei Komoot: Standort und zuletzt gesuchte Orte, bevor man tippt
            <View style={[styles.results, { backgroundColor: c.surface }, shadow]}>
              <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 300 }}>
                <Pressable
                  onPress={async () => {
                    Keyboard.dismiss();
                    setSearchOpen(false);
                    const me = await currentPosition();
                    if (!me) return Alert.alert('Standort nicht verfügbar', NO_LOCATION);
                    cameraRef.current?.flyTo({ center: me, zoom: Math.max(view?.zoom ?? 14, 14), duration: 600 });
                    openPin(me, null, 'Mein Standort');
                  }}
                  style={[styles.result, { borderBottomColor: c.line }]}
                >
                  <LocateFixed size={18} color={c.accent} />
                  <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: c.text }}>Aktueller Standort</Text>
                </Pressable>
                {recent.length > 0 && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 10, paddingBottom: 4 }}>
                    <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: c.muted }}>Zuletzt gesucht</Text>
                    <Pressable hitSlop={8} onPress={() => { setRecent([]); setSetting('planRecentPlaces', '[]'); }}>
                      <Text style={{ fontSize: 13, fontWeight: '600', color: c.danger }}>Löschen</Text>
                    </Pressable>
                  </View>
                )}
                {recent.map((r) => (
                  <Pressable key={`z${r.key}`} onPress={() => pick(r)} style={[styles.result, { borderBottomColor: c.line }]}>
                    <Clock size={18} color={c.muted} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }} numberOfLines={1}>{r.name}</Text>
                      {!!r.detail && <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>{r.detail}</Text>}
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          )}
          {searchOpen && query.trim().length >= 2 && (
            <View style={[styles.results, { backgroundColor: c.surface }, shadow]}>
              <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 300 }}>
                {results.map((r) => (
                  <Pressable key={r.key} onPress={() => pick(r)} style={[styles.result, { borderBottomColor: c.line }]}>
                    {r.peak ? <Mountain size={18} color="#8A5A2B" /> : <MapPin size={18} color={c.muted} />}
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }} numberOfLines={1}>
                        {r.name}
                      </Text>
                      {!!r.detail && (
                        <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>
                          {r.detail}
                        </Text>
                      )}
                    </View>
                  </Pressable>
                ))}
                {results.length === 0 && !searching && (
                  <Text style={{ padding: 12, color: c.muted }}>{searchError ?? 'Nichts gefunden'}</Text>
                )}
                {results.length > 0 && searchError && <Text style={{ padding: 12, fontSize: 13, color: c.muted }}>{searchError}</Text>}
              </ScrollView>
            </View>
          )}
          {moving != null && (
            <Pressable onPress={() => setMoving(null)} style={[styles.hintRow, { backgroundColor: '#FFD43B' }, shadow]}>
              <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: '#222' }}>Tippe auf die neue Stelle für Punkt {marker(moving)}</Text>
              <X size={18} color="#222" />
            </Pressable>
          )}
          {points.length === 1 && moving == null && !searchOpen && !target && !pin && (
            <Text style={[styles.hint, { backgroundColor: c.surface, color: c.text }, shadow]}>Jetzt das Ziel antippen. Später: auf die Linie tippen setzt einen Zwischenstopp</Text>
          )}
          {points.length === 0 && !searchOpen && !target && !pin && (
            <>
              <Text style={[styles.hint, { backgroundColor: c.surface, color: c.text }, shadow]}>Tippe auf die Karte, um das Ziel zu setzen. Start ist dein Standort</Text>
              <Pressable onPress={startHere} style={[styles.hintRow, { backgroundColor: c.accent, alignSelf: 'flex-start' }, shadow]}>
                <LocateFixed size={18} color={c.onAccent} />
                <Text style={{ fontSize: 14, fontWeight: '700', color: c.onAccent }}>Mein Standort als Start</Text>
              </Pressable>
            </>
          )}
          {target && !searchOpen && !pin && (
            <Text style={[styles.hint, { backgroundColor: c.surface, color: c.text }, shadow]}>Tippe auf das Fähnchen „{target.name}“, um es als Wegpunkt zu setzen</Text>
          )}
        </View>
        {pin && (
          <View style={[styles.pinCard, { backgroundColor: c.surface }, shadow, pc && { right: undefined, width: 420 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 20, fontWeight: '800', color: c.text }} numberOfLines={1}>{pin.title}</Text>
                {pin.away != null && (
                  <Text style={{ fontSize: 14, color: c.accentText }}>{pin.away < 1000 ? `${Math.round(pin.away)} m` : km(pin.away)} von dir entfernt</Text>
                )}
              </View>
              <Pressable hitSlop={10} onPress={() => setPin(null)} accessibilityLabel="Markierung entfernen">
                <X size={22} color={c.text} />
              </Pressable>
            </View>
            {points.length >= 2 && (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {([['ende', 'Ans Ende'], ['zwischen', 'Zwischenstopp']] as const).map(([id, label]) => {
                  const on = pinMode === id;
                  return (
                    <Pressable
                      key={id}
                      onPress={() => { setPinMode(id); setSetting('planPinMode', id); }}
                      style={[styles.radio, { backgroundColor: on ? c.accentSoft : c.surface2 }]}
                    >
                      <View style={[styles.radioDot, { borderColor: on ? c.accent : c.muted }]}>
                        {on && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.accent }} />}
                      </View>
                      <Text style={{ fontSize: 15, fontWeight: '600', color: on ? c.accentText : c.text }} numberOfLines={1}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {points.length === 0 && pin.me && (
                <Pressable onPress={() => addPin(true)} style={[styles.hintRow, { backgroundColor: c.surface2 }]}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: c.text }}>Als Start</Text>
                </Pressable>
              )}
              {points.length > 0 && (
                <>
                  <Switch value={pin.follow} onValueChange={(v) => setPin((x) => (x ? { ...x, follow: v } : x))} trackColor={{ true: c.accent, false: c.line }} />
                  <Text style={{ flex: 1, fontSize: 14, color: c.text }} numberOfLines={2}>{pin.follow ? 'Wegen folgen' : 'Gerade Linie'}</Text>
                </>
              )}
              <Pressable onPress={() => addPin()} style={[styles.hintRow, { backgroundColor: c.accent, marginLeft: points.length > 0 ? 0 : 'auto' }]}>
                <Plus size={18} color={c.onAccent} />
                <Text style={{ fontSize: 15, fontWeight: '700', color: c.onAccent }}>
                  {points.length === 0 ? (pin.me ? 'Als Ziel ab Standort' : 'Als Start setzen') : points.length === 1 ? 'Als Ziel setzen' : 'Zur Tour hinzufügen'}
                </Text>
              </Pressable>
            </View>
          </View>
        )}
        {busy && (
          <View style={[styles.busy, { backgroundColor: c.surface }, shadow]}>
            <ActivityIndicator color={c.accent} />
          </View>
        )}
      </View>

      <View style={[styles.panel, { backgroundColor: c.surface, paddingBottom: insets.bottom + 8 }, shadow, pc && styles.panelPc]}>
        {error && <Text style={{ fontSize: 12, color: c.danger }}>{error}</Text>}
        {route && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable onPress={() => setProfileOpen((v) => !v)} accessibilityLabel={profileOpen ? 'Höhenprofil zuklappen' : 'Höhenprofil und Details zeigen'} style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <ValueGrid
                small
                columns={4}
                items={[
                  { label: 'Zeit', value: duration(route.duration) },
                  { label: 'Distanz', value: kmExact(route.distance) },
                  { label: 'Aufstieg', value: route.routed ? meters(route.ascent) : '–' },
                  { label: 'Abstieg', value: route.routed ? meters(route.descent) : '–' },
                ]}
              />
            </View>
          </Pressable>
            {/* Knopf: Höhenprofil und Details zusätzlich einblenden */}
            <Pressable
              hitSlop={6}
              onPress={() => setProfileOpen((v) => !v)}
              accessibilityLabel={profileOpen ? 'Höhenprofil ausblenden' : 'Höhenprofil einblenden'}
              style={[styles.chartBtn, { backgroundColor: profileOpen ? c.accent : c.surface2 }]}
            >
              <TrendingUp size={18} color={profileOpen ? c.onAccent : c.text} />
            </Pressable>
          </View>
        )}
        {profileOpen && profile.filter((p) => p.y != null).length > 1 && (
          <>
            <ProfileChart data={profile} unit="m" color={c.accent} height={chartH} bands={grades} cursor={cursor} onCursor={setCursor} label={(i) => `${km(profile[i].x)} · ${profile[i].y != null ? meters(profile[i].y!) : '–'}`} />
            <GradeLegend size={11} />
          </>
        )}
        {profileOpen && ways && <WayBar ways={ways} />}
        {profileOpen && route && (
          // Weitere Details wie bei Komoot (aufgeklappt): höchster und tiefster Punkt, Ø-Tempo
          <ValueGrid
            small
            columns={3}
            items={[
              { label: 'Höchster Punkt', value: eleRange ? meters(eleRange.max) : '–' },
              { label: 'Tiefster Punkt', value: eleRange ? meters(eleRange.min) : '–' },
              { label: 'Ø-Tempo', value: route.duration > 0 ? `${((route.distance / route.duration) * 3.6).toFixed(1).replace('.', ',')} km/h` : '–' },
            ]}
          />
        )}
        <View style={{ flexDirection: 'row', gap: 5 }}>
          <Tool icon={Undo2} label="Zurück" disabled={undoStack.current.length === 0} onPress={undo} />
          <Tool icon={Redo2} label="Vorwärts" disabled={redoStack.current.length === 0} onPress={redo} />
          <Tool icon={Repeat} label="Rundtour" disabled={points.length < 2 || loop} onPress={roundTrip} />
          <Tool icon={ArrowLeftRight} label="Umkehren" disabled={points.length < 2} onPress={reverse} />
          <Tool icon={Save} label={dirty || !planId ? 'Speichern' : 'Gespeichert'} disabled={!route} onPress={() => save(fromRecording ? backToRecording : undefined)} />
          {!IS_WEB && <Tool icon={Navigation} label="Nachfahren" disabled={!route} onPress={follow_} accent />}
        </View>
      </View>
      </View>

      <OptionSheet
        visible={menu}
        title={name || 'Tour planen'}
        value=""
        options={[
          ...(planId ? [{ id: 'rename', label: 'Umbenennen', icon: <Pencil size={20} color={c.text} /> }] : []),
          { id: 'rate', label: rating ? `Bewertung: ${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}` : 'Bewerten', icon: <Star size={20} color="#F08C00" fill={rating ? '#F08C00' : 'transparent'} /> },
          { id: 'follow', label: follow ? 'Neue Punkte: Wegen folgen (antippen = gerade Linie)' : 'Neue Punkte: gerade Linie (antippen = Wegen folgen)', icon: <RouteIcon size={20} color={c.text} /> },
          ...(points.length > 1 && straightKeys.size > 0 ? [{ id: 'allFollow', label: 'Ganze Route Wegen folgen lassen', icon: <RouteIcon size={20} color={c.text} /> }] : []),
          ...(points.length > 1 && route?.routed ? [{ id: 'allStraight', label: 'Ganze Route als gerade Linien', icon: <RouteIcon size={20} color={c.text} /> }] : []),
          { id: 'list', label: 'Wegpunkte als Liste', icon: <List size={20} color={c.text} /> },
          { id: 'mine', label: showMine ? 'Meine Touren ausblenden' : 'Meine Touren einblenden', icon: showMine ? <EyeOff size={20} color={c.text} /> : <Eye size={20} color={c.text} /> },
          ...(route && !IS_WEB ? [{ id: 'offline', label: 'Karte offline speichern', icon: <CloudDownload size={20} color={c.text} /> }] : []),
          ...(planId && route ? [{ id: 'copy', label: 'Als neue Planung speichern', icon: <Copy size={20} color={c.text} /> }] : []),
          ...(route ? [{ id: 'gpx', label: 'GPX teilen', icon: <Share2 size={20} color={c.text} /> }] : []),
          ...(planId ? [{ id: 'delete', label: 'Löschen', icon: <Trash size={20} color={c.danger} /> }] : []),
        ]}
        onSelect={(id) => {
          setTimeout(() => {
            if (id === 'rename') rename();
            if (id === 'rate') setRateOpen(true);
            if (id === 'follow') setFollow((v) => !v);
            if (id === 'allFollow') setAllStraight(false);
            if (id === 'allStraight') setAllStraight(true);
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

      <PointList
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

/** Kleiner Knopf in der Leiste unter der Karte: Symbol mit Beschriftung */
function Tool({ icon: Icon, label, onPress, disabled, accent }: { icon: typeof Undo2; label: string; onPress: () => void; disabled?: boolean; accent?: boolean }) {
  const c = useColors();
  const fg = accent ? c.onAccent : c.text;
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.tool, { backgroundColor: accent ? c.accent : c.surface2, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}
    >
      <Icon size={19} color={fg} />
      <Text style={{ fontSize: 10, fontWeight: '600', color: fg }} numberOfLines={1} allowFontScaling={false}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Alle Wegpunkte als Liste: Reihenfolge ändern, löschen, auf der Karte zeigen */
function PointList({
  visible, points, loop, label, onClose, onMove, onDelete, onShow,
}: {
  visible: boolean; points: LngLat[]; loop: boolean; label: (i: number) => string; onClose: () => void;
  onMove: (i: number, dir: -1 | 1) => void; onDelete: (i: number) => void; onShow: (i: number) => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const count = loop ? points.length - 1 : points.length;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose} />
      <View style={{ backgroundColor: c.surface, borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, padding: 16, paddingBottom: insets.bottom + 12, maxHeight: '70%' }}>
        <Text style={{ fontSize: 18, fontWeight: '700', color: c.text, marginBottom: 8 }}>Wegpunkte</Text>
        <ScrollView>
          {count === 0 && <Text style={{ color: c.muted }}>Noch keine Punkte gesetzt.</Text>}
          {points.slice(0, count).map((p, i) => (
            <View key={`${i}-${p[0]}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }}>
              <View style={[styles.wp, { backgroundColor: i === 0 ? c.accent : i === points.length - 1 ? '#E8642C' : '#2F6FDE' }]}>
                <Text style={styles.wpText}>{label(i)}</Text>
              </View>
              <Pressable style={{ flex: 1 }} onPress={() => onShow(i)}>
                <Text style={{ fontSize: 15, color: c.text }}>{i === 0 ? 'Start' : i === points.length - 1 ? 'Ziel' : `Punkt ${i + 1}`}</Text>
                <Text style={{ fontSize: 12, color: c.muted }}>{p[1].toFixed(5)}, {p[0].toFixed(5)} · auf Karte zeigen</Text>
              </Pressable>
              <Pressable hitSlop={6} disabled={i === 0} onPress={() => onMove(i, -1)} style={{ opacity: i === 0 ? 0.3 : 1 }}>
                <ChevronUp size={22} color={c.text} />
              </Pressable>
              <Pressable hitSlop={6} disabled={i >= count - 1} onPress={() => onMove(i, 1)} style={{ opacity: i >= count - 1 ? 0.3 : 1 }}>
                <ChevronDown size={22} color={c.text} />
              </Pressable>
              <Pressable hitSlop={6} onPress={() => onDelete(i)}>
                <Trash size={20} color={c.danger} />
              </Pressable>
            </View>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

/** Abschnitte der Route zum Zeichnen: die, die Wegen folgen (routed) oder die geraden */
function partsFeature(route: RouteResult, routed: boolean): GeoJSON.Feature {
  const parts = route.parts ?? [{ line: route.line, routed: route.routed }];
  const lines = parts.filter((x) => x.routed === routed && x.line.length > 1).map((x) => x.line.map((q) => [q[0], q[1]]));
  return { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: lines } };
}

const styles = StyleSheet.create({
  chartBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  pinCard: { position: 'absolute', left: 10, right: 10, bottom: 10, borderRadius: radius.l, padding: 14, gap: 10 },
  radio: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 10, borderRadius: radius.m },
  radioDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tool: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 7, borderRadius: radius.m },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.m },
  cursorDot: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#2F6FDE', borderWidth: 3, borderColor: '#fff' },
  wp: { minWidth: 26, height: 26, borderRadius: 13, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  wpText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  searchWrap: { position: 'absolute', top: 12, left: 12, right: 70, gap: 8 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, borderRadius: 23, paddingHorizontal: 14 },
  results: { borderRadius: radius.m, overflow: 'hidden' },
  result: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  targetLabel: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: 200, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, marginBottom: 2 },
  hint: { fontSize: 14, fontWeight: '600', paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.m, overflow: 'hidden' },
  busy: { position: 'absolute', bottom: 16, alignSelf: 'center', padding: 10, borderRadius: 20 },
  panelPc: { width: 420, padding: 16, gap: 14, borderTopRightRadius: 0, borderTopLeftRadius: 0 },
  panel: { padding: 10, gap: 8, borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l },
});
