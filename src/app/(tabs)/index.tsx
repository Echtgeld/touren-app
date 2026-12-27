import { type CameraRef, GeoJSONSource, Layer, UserLocation } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { ChevronDown, ChevronRight, ChevronUp, Ellipsis, Expand, Flag, House, LocateFixed, MapPin, MapPinPlus, Mountain, Navigation, Pause, Play, Route as RouteIcon, Settings, Signpost, Square, Undo2, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Linking, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppMap } from '@/components/AppMap';
import { PlaceSheet } from '@/components/PlaceSheet';
import { MapCamera } from '@/components/MapCamera';
import { HomeSheet } from '@/components/HomeSheet';
import { LocationSheet } from '@/components/LocationSheet';
import { MapRoundButton, MapTypeButton, PeakButton } from '@/components/MapTypeButton';
import { MarkerLayer } from '@/components/MarkerLayer';
import { type PeakArea, PeakLayer, peakArea, PeakPin } from '@/components/PeakLayer';
import { BottomSheet, SheetRow } from '@/components/BottomSheet';
import { OptionSheet } from '@/components/OptionSheet';
import { ProfileChart } from '@/components/ProfileChart';
import { RecordingSettings } from '@/components/RecordingSettings';
import { RouteLayer } from '@/components/RouteLayer';
import { SportPicker } from '@/components/SportPicker';
import { type SheetStage, SwipeSheet } from '@/components/SwipeSheet';
import { useTabBarSpace } from '@/components/FloatingTabBar';
import { Button, RoundButton } from '@/components/ui';
import { addMarker, deletePlan, getLastSport, getPlan, getPoints, getRecordingState, getSetting, getSport, getTour, lastPoint, markAsRide, RIDE, speedKindOf, savePlan, listMarkers, listSports, type Marker, type RecordingState, setSetting, type Sport } from '@/lib/db';
import { clock, distanceParts, meterParts, meters, type Parts, speedParts } from '@/lib/format';
import { avgSpeedReady, buildProfile, computeStats, haversine, type ProfilePoint, toLineString, type TourStats } from '@/lib/geo';
import { MARKER_KINDS } from '@/lib/markers';
import { autoDem } from '@/lib/dem';
import { autoMatchTour } from '@/lib/mapMatch';
import { usePeakSwitch } from '@/lib/peakSwitch';
import { findPeaks, mergePeaks, PEAK_RADIUS, type PeakVisit } from '@/lib/peaks';
import { getHome } from '@/lib/home';
import type { Place } from '@/lib/placeSearch';
import { fillMissingPlaces } from '@/lib/places';
import { tourLooksLikeRide } from '@/lib/rides';
import { ensurePermissions, pauseRecording, restoreRecording, resumeRecording, startRecording, stopRecording } from '@/lib/recorder';
import { boxOf, fitBox } from '@/lib/mapFit';
import { FLOAT_GAP, radius, shadow, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';
import { getDefault } from '@/lib/defaults';
import { type BackRoute, getBackRoute, getNavState, guideSource, locate, locateFrom, makeGuide, type NavState, resetNav, setBackRoute } from '@/lib/guideNav';
import { planFromTour } from '@/lib/importExport';
import { planTime } from '@/lib/planTime';
import { brouterProfile, brouterRoute, type LngLat, routeFromLine, type RouteResult, type RoutePoint, straightRoute, thinLine } from '@/lib/routing';
import { useAppActive } from '@/lib/useAppActive';

type Value = { label: string; parts: Parts };
type Guide = { id: number; key: string; name: string; line: [number, number][]; sport: string; planId: number | null; tourId: number | null };

function loadGuide(): Guide | null {
  // geplante Tour („p:<id>“) oder aufgezeichnete Tour (<id>)
  const src = guideSource();
  if (!src) return null;
  return {
    id: src.planId ? -src.planId : src.tourId ?? 0,
    key: `${src.key}#${getSetting('guideRev') ?? ''}`,
    name: src.name,
    line: src.line.map((p) => [p[0], p[1]] as [number, number]),
    sport: src.sport,
    planId: src.planId,
    tourId: src.tourId,
  };
}

/** Aktueller Standort: letzter aufgezeichneter Punkt oder GPS */
async function here(): Promise<LngLat | null> {
  const st = getRecordingState();
  const p = st ? lastPoint(st.tourId) : null;
  if (p && Date.now() - p.t < 120_000) return [p.lon, p.lat];
  try {
    const l = (await Location.getLastKnownPositionAsync({ maxAge: 60_000 })) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }));
    return [l.coords.longitude, l.coords.latitude];
  } catch {
    return p ? [p.lon, p.lat] : null;
  }
}

function routeKind(sport: string) {
  const s = getSport(sport);
  return brouterProfile(s?.icon, s?.name);
}

function clockTime(ms: number) {
  return new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

export default function RecordScreen() {
  const appActive = useAppActive();
  const c = useColors();
  const barSpace = useTabBarSpace();
  const insets = useSafeAreaInsets();
  const { mapStyle } = useMapType('aufzeichnen');
  const [hasPermission, setHasPermission] = useState(false);
  const [sports, setSports] = useState<Sport[]>([]);
  const [sport, setSport] = useState<string | null>(null);
  const [rec, setRec] = useState<RecordingState>(getRecordingState());
  const [stats, setStats] = useState<TourStats | null>(null);
  const [shape, setShape] = useState<GeoJSON.Feature | null>(null);
  const [markers, setMarkers] = useState<Marker[]>([]);
  const [profile, setProfile] = useState<ProfilePoint[]>([]);
  const [standing, setStanding] = useState(false);
  const [markerSheet, setMarkerSheet] = useState(false);
  const [follow, setFollow] = useState(true);
  const [page, setPage] = useState(0);
  const [pageWidth, setPageWidth] = useState(0);
  const [guide, setGuide] = useState<Guide | null>(null);
  const [back, setBack] = useState<BackRoute | null>(getBackRoute());
  const [nav, setNav] = useState<NavState | null>(null);
  const [guideSheet, setGuideSheet] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [goalSheet, setGoalSheet] = useState(false);
  const [near, setNear] = useState<LngLat | null>(null);
  const [home, setHomeState] = useState(getHome);
  const [homeSheet, setHomeSheet] = useState(false);
  const [locationSheet, setLocationSheet] = useState(false);
  /** Ziel-Fenster: Distanz und Ankunft am Startpunkt */
  const [startInfo, setStartInfo] = useState('');
  const startRequest = useRef<AbortController | null>(null);
  // Unteres Fenster: nur Zeiten, dazu die Werte oder dazu das Menü (wischen wie bei Komoot)
  const [stage, setStage] = useState<SheetStage>(1);
  const [sheetH, setSheetH] = useState(0);
  const [tourMenu, setTourMenu] = useState(false);
  const [moreSettings, setMoreSettings] = useState(false);
  const cameraRef = useRef<CameraRef>(null);
  const win = useWindowDimensions();
  // Oberkante des unteren Fensters, darüber stehen die Kartenknöpfe
  const sheetTop = barSpace + 8 + sheetH;
  const showBox = useRef((_line: Parameters<typeof boxOf>[0]) => {});
  showBox.current = (line) => {
    const box = boxOf(line);
    if (!box) return;
    const padding = { top: insets.top + (guide ? 90 : 24), bottom: sheetTop + 24, left: 40, right: 70 };
    setFollow(false);
    cameraRef.current?.fitBounds(fitBox(box, win, padding), { padding, duration: 800 });
  };
  // Gipfel: Bereich der Karte, für den sie geladen sind, und die auf dieser Aufzeichnung erreichten
  const [area, setArea] = useState<PeakArea | null>(null);
  const peakSwitch = usePeakSwitch('aufzeichnen');
  const [peaks, setPeaks] = useState<PeakVisit[]>([]);
  const [peakSheet, setPeakSheet] = useState(false);
  const peakScan = useRef<{ tourId: number; count: number; found: PeakVisit[] }>({ tourId: 0, count: 0, found: [] });
  const lastView = useRef<{ center: [number, number]; zoom: number } | null>(null);

  useEffect(() => {
    Location.getForegroundPermissionsAsync().then(async ({ status }) => {
      if (status === 'granted') setHasPermission(true);
      else setHasPermission((await Location.requestForegroundPermissionsAsync()).status === 'granted');
    });
    restoreRecording();
  }, []);

  // Live-Werte alle 2 Sekunden aus der Datenbank lesen
  const refresh = useCallback(() => {
    const s = getRecordingState();
    setRec(s);
    if (!s) return;
    const tour = getTour(s.tourId);
    if (!tour) return;
    const pts = getPoints(s.tourId);
    const kind = speedKindOf(tour.sport);
    setStats(computeStats(pts, tour.started_at, null, kind));
    setShape(toLineString(pts));
    setMarkers(listMarkers(s.tourId));
    setProfile(buildProfile(pts, kind));
    // Gipfel mit derselben Erkennung wie bei der gespeicherten Tour, nach dem ersten Mal nur auf den neuen Punkten
    const scan = peakScan.current;
    if (scan.tourId !== s.tourId || pts.length < scan.count) Object.assign(scan, { tourId: s.tourId, count: 0, found: [] });
    if (pts.length > scan.count) {
      if (tour.sport !== RIDE) scan.found = mergePeaks(scan.found, findPeaks(pts.slice(Math.max(0, scan.count - 1))));
      scan.count = pts.length;
    }
    setPeaks(scan.found);
    // Auto-Pause: kein neuer Punkt seit 20 s oder zu langsam → Bewegungszeit steht
    const last = pts[pts.length - 1];
    setStanding(!s.paused && !!last && (Date.now() - last.t > 20_000 || (last.speed != null && last.speed >= 0 && last.speed < 0.6)));
    // Restweg und Abweichung beim Nachfahren (rechnet der Standort-Task mit)
    const n = getSetting('guideTour') ? getNavState() : null;
    setNav(n && Date.now() - n.t < 5 * 60_000 ? n : null);
  }, []);

  useFocusEffect(
    useCallback(() => {
      // Sportarten neu laden (können im Profil geändert worden sein), Vorgabe = zuletzt benutzt
      const list = listSports();
      setSports(list);
      setSport((prev) => {
        if (prev && list.some((s) => s.id === prev)) return prev;
        // Voreinstellung: zuletzt benutzte Sportart oder eine feste (Einstellungen → Voreinstellungen)
        const pref = getDefault('recordStartSport');
        const last = pref === 'zuletzt' ? getLastSport() : pref;
        return list.find((s) => s.id === last)?.id ?? list[0]?.id ?? null;
      });
      // Vorlage zum Nachfahren (aus der Tourdetail-Seite gesetzt)
      const g = loadGuide();
      setBack(getBackRoute());
      setGuide((prev) => {
        if (g && g.key !== prev?.key && !getRecordingState()) {
          setFollow(false);
          setTimeout(() => showBox.current(g.line), 300);
        }
        return g;
      });
      // Nur im Vordergrund aktualisieren: Im Hintergrund (gesperrtes iPhone) darf die App
      // nicht rechnen oder die Karte zeichnen, sonst beendet iOS sie und es fehlen GPS-Punkte.
      let id: ReturnType<typeof setInterval> | null = null;
      const start = () => {
        if (id) return;
        refresh();
        id = setInterval(refresh, 2000);
      };
      const stop = () => {
        if (id) clearInterval(id);
        id = null;
      };
      if (AppState.currentState === 'active') start();
      const sub = AppState.addEventListener('change', (st) => (st === 'active' ? start() : stop()));
      return () => {
        stop();
        sub.remove();
      };
    }, [refresh]),
  );

  async function onStart() {
    if (!sport) {
      Alert.alert('Keine Sportart', 'Lege in den Einstellungen zuerst eine Sportart an.');
      return;
    }
    const perm = await ensurePermissions();
    if (perm === 'denied') {
      Alert.alert('Standort nicht freigegeben', 'Bitte erlaube Summit den Standortzugriff in den Einstellungen.', [
        { text: 'Abbrechen', style: 'cancel' },
        { text: 'Einstellungen', onPress: () => Linking.openSettings() },
      ]);
      return;
    }
    setHasPermission(true);
    if (perm === 'foreground') {
      Alert.alert(
        'Hinweis',
        'Ohne „Immer“-Standortzugriff stoppt die Aufzeichnung, wenn der Bildschirm aus ist. Ändern kannst du das unter Einstellungen → Apps → Summit → Standort.',
      );
    }
    setStats(null);
    setShape(null);
    setFollow(true);
    setPage(0);
    setStage(1);
    await startRecording(sport);
    refresh();
  }

  function onStop() {
    Alert.alert('Tour beenden?', undefined, [
      { text: 'Weiter aufzeichnen', style: 'cancel' },
      {
        text: 'Beenden und speichern',
        onPress: async () => {
          const id = await stopRecording();
          setRec(null);
          setStats(null);
          setShape(null);
          // Ein beim Aufzeichnen eingegebenes Ziel wird nach der Tour nicht mehr gebraucht
          const src = guideSource();
          if (src?.planId && getPlan(src.planId)?.source === 'ziel') removeGuide();
          if (id) {
            if (await askRide(id)) markAsRide(id);
            // Spur an die Wege anpassen (Einstellung, braucht Internet, sonst bleibt sie wie aufgezeichnet)
            setBusy('Spur wird an die Wege angepasst …');
            try {
              await autoMatchTour(id);
              setBusy('Höhen werden ermittelt …');
              await autoDem(id);
            } finally {
              setBusy(null);
            }
            fillMissingPlaces();
            router.push(`/tour/${id}`);
          }
          else Alert.alert('Tour verworfen', 'Es wurden noch keine Wegpunkte aufgezeichnet.');
        },
      },
    ]);
  }

  /** Passt das Tempo zu Bus oder Auto, einmal nachfragen. So verfälscht eine vergessene Umstellung die Statistik nicht. */
  function askRide(id: number): Promise<boolean> {
    if (!tourLooksLikeRide(id)) return Promise.resolve(false);
    return new Promise((resolve) =>
      Alert.alert('Als Fahrt speichern?', 'Das Tempo passt zu Bus oder Auto. Eine Fahrt zählt nicht in der Statistik. Ändern kannst du das jederzeit beim Bearbeiten der Tour.', [
        { text: 'Nein, als Tour', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Als Fahrt', onPress: () => resolve(true) },
      ]),
    );
  }

  async function onPauseToggle() {
    if (rec?.paused) await resumeRecording();
    else await pauseRecording();
    refresh();
  }

  /** Vorlage als bearbeitbare Planung (aus einer gefahrenen Tour wird dafür eine Planung angelegt) */
  function editablePlan(): number | null {
    const src = guideSource();
    if (!src) return null;
    if (src.planId) return src.planId;
    const id = src.tourId ? planFromTour(src.tourId) : null;
    if (id) setSetting('guideTour', `p:${id}`);
    return id;
  }

  function reloadGuide() {
    resetNav();
    setNav(null);
    setBack(getBackRoute());
    setGuide(loadGuide());
  }

  function removeGuide() {
    const src = guideSource();
    if (src?.planId && getPlan(src.planId)?.source === 'ziel') deletePlan(src.planId);
    setSetting('guideTour', '');
    setBackRoute(null);
    resetNav();
    setNav(null);
    setBack(null);
    setGuide(null);
  }

  function adjustRoute() {
    const id = editablePlan();
    if (!id) return Alert.alert('Nicht möglich', 'Die Vorlage hat zu wenige Punkte.');
    router.push({ pathname: '/plan/[id]', params: { id: String(id), from: 'aufzeichnen' } });
  }

  /** Startpunkt der laufenden Aufzeichnung, davor der Anfang der Vorlage */
  function startPoint(): LngLat | null {
    const st = getRecordingState();
    const first = st ? getPoints(st.tourId)[0] : null;
    return first ? [first.lon, first.lat] : guide?.line[0] ?? null;
  }

  async function backToStart() {
    const start = startPoint();
    if (!guide || !start) return;
    setBusy('Weg zum Start wird berechnet …');
    try {
      const pos = await here();
      if (!pos) return Alert.alert('Kein Standort', 'Warte kurz, bis der Standort da ist.');
      const { profile, kind } = routeKind(guide.sport);
      let r;
      try {
        r = await brouterRoute([pos, start], profile, kind);
      } catch {
        r = straightRoute([pos, start], kind);
        Alert.alert('Ohne Netz', 'Der Weg zum Start ist nur als gerade Linie eingezeichnet.');
      }
      setBackRoute({ line: thinLine(r.line), duration: planTime(r.line, guide.sport, r.duration).main });
      reloadGuide();
      showBox.current(r.line);
    } finally {
      setBusy(null);
    }
  }

  /** Wegpunkte der Planung, die vom Standort aus noch vor einem liegen */
  function remainingWaypoints(plan: { line: string; waypoints: string }, pos: LngLat): LngLat[] {
    const line = JSON.parse(plan.line) as RoutePoint[];
    const wps = JSON.parse(plan.waypoints) as LngLat[];
    const g = makeGuide(line);
    const cur = locate(g, pos[1], pos[0], null).along;
    let from = 0;
    const rest: LngLat[] = [];
    for (const w of wps) {
      const l = locateFrom(g, w[1], w[0], from);
      from = l.idx;
      if (l.along > cur + 30) rest.push(w);
    }
    return rest;
  }

  /** Ziel gewählt (Suche oder langes Drücken auf die Karte): gibt es schon eine Vorlage, nachfragen */
  function chooseGoal(target: LngLat, name: string) {
    closeGoalSheet();
    if (!guide) return routeToGoal(target, name, false);
    setTimeout(() => {
      Alert.alert(name, 'Wie soll das Ziel dazukommen?', [
        { text: 'Danach anfahren', onPress: () => routeToGoal(target, name, true) },
        { text: 'Stattdessen hierhin', onPress: () => routeToGoal(target, name, false) },
        { text: 'Abbrechen', style: 'cancel' },
      ]);
    }, 400);
  }

  /** Route vom Standort zum Ziel (bei „danach“ über die restlichen Wegpunkte der Vorlage) und als Vorlage zum Nachfahren setzen */
  async function routeToGoal(target: LngLat, name: string, append: boolean) {
    setBusy('Weg zum Ziel wird berechnet …');
    try {
      const pos = await here();
      if (!pos) return Alert.alert('Kein Standort', 'Warte kurz, bis der Standort da ist.');
      const st = getRecordingState();
      let sportId = (st ? getTour(st.tourId)?.sport : null) ?? sport ?? guide?.sport ?? '';
      let pts: LngLat[] = [pos, target];
      let goalName = `Ziel: ${name}`;
      if (append) {
        const pid = editablePlan();
        const plan = pid ? getPlan(pid) : null;
        if (plan) {
          pts = [pos, ...remainingWaypoints(plan, pos), target];
          goalName = `${plan.name} → ${name}`;
          sportId = plan.sport;
        }
      }
      const { profile, kind } = routeKind(sportId);
      let r: RouteResult;
      try {
        r = await brouterRoute(pts, profile, kind);
      } catch {
        r = straightRoute(pts, kind);
        Alert.alert('Ohne Netz', 'Der Weg zum Ziel ist nur als gerade Linie eingezeichnet.');
      }
      // Vorheriges vorübergehendes Ziel aufräumen
      const old = guideSource();
      const oldPlan = old?.planId ? getPlan(old.planId) : null;
      if (oldPlan?.source === 'ziel') deletePlan(oldPlan.id);
      const nid = savePlan(null, {
        name: goalName,
        sport: sportId,
        waypoints: JSON.stringify(pts),
        line: JSON.stringify(thinLine(r.line)),
        routed: r.routed ? 1 : 0,
        distance: r.distance,
        ascent: r.ascent,
        descent: r.descent,
        duration: r.duration,
        ways: r.ways ? JSON.stringify(r.ways) : null,
        source: 'ziel',
      });
      setSetting('guideTour', `p:${nid}`);
      setBackRoute(null);
      reloadGuide();
      showBox.current(r.line);
    } finally {
      setBusy(null);
    }
  }

  async function openGoalSheet() {
    setHomeState(getHome());
    setStartInfo('Weg wird berechnet …');
    setGoalSheet(true);
    startRequest.current?.abort();
    const ctrl = new AbortController();
    startRequest.current = ctrl;
    const pos = await here();
    if (ctrl.signal.aborted) return;
    setNear(pos);
    const info = await wayToStart(pos, ctrl.signal);
    if (!ctrl.signal.aborted) setStartInfo(info);
  }

  function closeGoalSheet() {
    startRequest.current?.abort();
    setGoalSheet(false);
  }

  /** Distanz und Ankunft am Startpunkt. Ohne Netz gilt der Weg, den man gekommen ist. */
  async function wayToStart(pos: LngLat | null, signal: AbortSignal): Promise<string> {
    const start = startPoint();
    if (!pos || !start) return 'Warte noch auf den Standort';
    if (haversine(pos[1], pos[0], start[1], start[0]) < 50) return 'Du bist am Startpunkt';
    const st = getRecordingState();
    const sportId = (st ? getTour(st.tourId)?.sport : null) ?? guide?.sport ?? sport ?? '';
    const { profile, kind } = routeKind(sportId);
    const text = (r: RouteResult) => `${distanceParts(r.distance).join(' ')} · Ankunft etwa ${clockTime(Date.now() + planTime(r.line, sportId, r.duration).main * 1000)}`;
    // Bei schlechtem Empfang nicht lange warten
    const limit = new AbortController();
    const stop = () => limit.abort();
    const timer = setTimeout(stop, 8000);
    signal.addEventListener('abort', stop);
    try {
      return text(await brouterRoute([pos, start], profile, kind, limit.signal));
    } catch {
      const pts = st ? getPoints(st.tourId) : [];
      if (pts.length < 2) return `${distanceParts(haversine(pos[1], pos[0], start[1], start[0])).join(' ')} Luftlinie`;
      const track = pts.filter((p) => p.acc == null || p.acc <= 35).reverse().map((p): RoutePoint => [p.lon, p.lat, p.ele ?? undefined]);
      return `${text(routeFromLine(thinLine(track), kind))} (wie gekommen)`;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    }
  }

  /** Ein zweites Fenster darf iOS erst öffnen, wenn das erste zu ist */
  function editHome() {
    closeGoalSheet();
    setTimeout(() => setHomeSheet(true), 400);
  }

  function homeSaved() {
    setHomeSheet(false);
    setTimeout(openGoalSheet, 400);
  }

  /** Vom Standort über die noch nicht erreichten Wegpunkte neu berechnen */
  async function recalcFromHere() {
    const pid = editablePlan();
    const plan = pid ? getPlan(pid) : null;
    if (!plan) return Alert.alert('Nicht möglich', 'Die Vorlage hat zu wenige Punkte.');
    setBusy('Route wird neu berechnet …');
    try {
      const pos = await here();
      if (!pos) return Alert.alert('Kein Standort', 'Warte kurz, bis der Standort da ist.');
      const rest = remainingWaypoints(plan, pos);
      if (!rest.length) return Alert.alert('Nichts mehr übrig', 'Alle Wegpunkte der Vorlage liegen schon hinter dir. Mit „Zurück zum Start“ bekommst du den Weg zum Start.');
      const pts: LngLat[] = [pos, ...rest];
      const { profile, kind } = routeKind(plan.sport);
      let r;
      try {
        r = plan.routed ? await brouterRoute(pts, profile, kind) : straightRoute(pts, kind);
      } catch {
        r = straightRoute(pts, kind);
        Alert.alert('Ohne Netz', 'Die neue Route ist nur mit geraden Linien verbunden.');
      }
      const name = /\(angepasst\)$/.test(plan.name) ? plan.name : `${plan.name} (angepasst)`;
      const nid = savePlan(name === plan.name ? plan.id : null, {
        name,
        sport: plan.sport,
        waypoints: JSON.stringify(pts),
        line: JSON.stringify(thinLine(r.line)),
        routed: r.routed ? 1 : 0,
        distance: r.distance,
        ascent: r.ascent,
        descent: r.descent,
        duration: r.duration,
        ways: r.ways ? JSON.stringify(r.ways) : plan.ways,
        source: plan.source === 'ziel' ? 'ziel' : null,
      });
      setSetting('guideTour', `p:${nid}`);
      setBackRoute(null);
      reloadGuide();
    } finally {
      setBusy(null);
    }
  }

  /** Karte auf die ganze bisher aufgezeichnete Tour, die Vorlage und den Weg zum Start zoomen */
  /** Zum Startpunkt führen: Mit Vorlage bleibt sie blass sichtbar, sonst wird der Start zum Ziel */
  function goBackToStart() {
    if (guide) return backToStart();
    const start = startPoint();
    if (!start) return Alert.alert('Noch kein Start', 'Warte kurz, bis der erste GPS-Punkt da ist.');
    routeToGoal(start, 'Start der Tour', false);
  }

  function showWholeRoute() {
    const recorded: number[][] = shape?.geometry.type === 'MultiLineString' ? shape.geometry.coordinates.flat() : [];
    showBox.current([...recorded, ...(guide?.line ?? []), ...(back?.line ?? [])]);
  }

  /** Kompass: Die Karte dreht nur nach Norden, wenn sie dem Standort gerade nicht folgt */
  function turnNorth(turn: () => void) {
    if (!follow) return turn();
    setFollow(false);
    setTimeout(turn, 50);
    setTimeout(() => setFollow(true), 500);
  }

  const recording = rec != null;
  const reached = useMemo(() => (recording ? peaks : []), [recording, peaks]);
  // Nach dem Erreichen steht der Gipfel ein paar Minuten oben auf der Karte
  const newest = reached[reached.length - 1];
  const freshPeak = newest && Date.now() - newest.t < 3 * 60_000 ? newest : null;
  const pages: Value[][] = [
    [
      { label: 'Distanz', parts: distanceParts(stats?.distance ?? 0) },
      { label: 'Tempo', parts: speedParts(standing || rec?.paused ? 0 : stats?.currentSpeed ?? null) },
      { label: 'Aufstieg', parts: meterParts(stats?.ascent ?? 0) },
      { label: 'Abstieg', parts: meterParts(stats?.descent ?? 0) },
    ],
    [
      { label: 'Höhe', parts: meterParts(stats?.currentEle ?? null) },
      { label: 'Ø-Tempo', parts: speedParts(stats && avgSpeedReady(stats) ? stats.avgSpeed : null) },
      { label: 'Tiefster Punkt', parts: meterParts(stats?.minEle ?? null) },
      { label: 'Höchster Punkt', parts: meterParts(stats?.maxEle ?? null) },
    ],
  ];

  return (
    <View style={[styles.container, { backgroundColor: c.bg }]}>
      {appActive && (
      <AppMap
        style={StyleSheet.absoluteFill}
        mapStyle={mapStyle}
        cameraRef={cameraRef}
        controlsTop={insets.top + (guide ? 80 : 8)}
        controlsBottom={sheetTop + 8}
        onNorth={turnNorth}
        controls={[
          <PeakButton key="gipfel" peaks={peakSwitch} />,
          <MapRoundButton key="alles" icon={Expand} label="Ganze Tour zeigen" disabled={!guide && !recording} onPress={showWholeRoute} />,
          <MapRoundButton key="ort" icon={LocateFixed} label="Mein Standort" disabled={!hasPermission} active={hasPermission && follow} onPress={() => setFollow(true)} />,
          <MapTypeButton key="typ" scope="aufzeichnen" />,
        ]}
        onLongPress={(e) => {
          const [lon, lat] = e.nativeEvent.lngLat;
          Alert.alert('Hierher navigieren?', 'Der Weg vom Standort zu diesem Punkt wird berechnet und als Vorlage zum Nachfahren angezeigt.', [
            { text: 'Abbrechen', style: 'cancel' },
            { text: 'Als Ziel', onPress: () => chooseGoal([lon, lat], 'Punkt auf der Karte') },
          ]);
        }}
        onRegionDidChange={(e) => {
          // Ausschnitt merken: Im Hintergrund wird die Karte entfernt und danach hier wieder geöffnet
          lastView.current = { center: e.nativeEvent.center, zoom: e.nativeEvent.zoom };
          const { bounds, zoom } = e.nativeEvent;
          setArea((prev) => peakArea(prev, bounds as PeakArea['bounds'], zoom));
        }}
        onRegionWillChange={(e) => {
          if (e.nativeEvent.userInteraction) setFollow(false);
        }}
      >
        <MapCamera
          ref={cameraRef}
          initialViewState={lastView.current ?? { center: [10.45, 51.16], zoom: 5 }}
          trackUserLocation={hasPermission && follow ? 'default' : undefined}
        />
        {guide && (
          <GeoJSONSource id="guide" data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: guide.line } }}>
            <Layer id="guide-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 8 }} />
            <Layer id="guide-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#2F6FDE', 'line-width': 5, 'line-dasharray': [1.5, 1.2], 'line-opacity': back ? 0.45 : 1 }} />
          </GeoJSONSource>
        )}
        {guide && back && (
          <GeoJSONSource id="guide-back" data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: back.line.map((p) => [p[0], p[1]]) } }}>
            <Layer id="back-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 8 }} />
            <Layer id="back-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#F08C00', 'line-width': 5, 'line-dasharray': [1.5, 1.2] }} />
          </GeoJSONSource>
        )}
        {shape && <RouteLayer shape={shape} />}
        <PeakLayer area={peakSwitch.on ? area : null} reached={reached} />
        {recording && <MarkerLayer markers={markers} />}
        {hasPermission && <UserLocation heading />}
      </AppMap>
      )}

      {guide && (
        <Pressable onPress={() => setGuideSheet(true)} style={[styles.guideChip, { top: insets.top + 12, backgroundColor: c.surface }, shadow]}>
          <View style={styles.guideRow}>
            <Navigation size={16} color={back ? '#F08C00' : '#2F6FDE'} />
            <Text style={{ fontSize: 15, flex: 1, color: c.text, fontWeight: '600' }} numberOfLines={1}>{back ? 'Zurück zum Start' : `Vorlage: ${guide.name}`}</Text>
            <Ellipsis size={18} color={c.muted} />
            <Pressable hitSlop={10} onPress={removeGuide}>
              <X size={18} color={c.muted} />
            </Pressable>
          </View>
          {busy ? (
            <Text style={{ color: c.muted, fontSize: 13 }}>{busy}</Text>
          ) : recording && nav ? (
            nav.off ? (
              <Text style={{ color: c.danger, fontSize: 13, fontWeight: '700' }}>Abseits der Route · {Math.round(nav.offDist)} m</Text>
            ) : (
              <Text style={{ color: c.muted, fontSize: 13 }} numberOfLines={1}>
                Noch {distanceParts(nav.remaining).join(' ')} · ↗ {meterParts(nav.ascentLeft).join(' ')} · an ca. {clockTime(Date.now() + nav.timeLeft * 1000)}
              </Text>
            )
          ) : null}
        </Pressable>
      )}

      <OptionSheet
        visible={guideSheet}
        title="Nachfahren"
        value=""
        options={[
          { id: 'adjust', label: 'Route anpassen' },
          { id: 'recalc', label: 'Ab hier neu berechnen' },
          back ? { id: 'backOff', label: 'Weg zum Start ausblenden' } : { id: 'back', label: 'Zurück zum Start' },
          { id: 'remove', label: 'Vorlage entfernen' },
        ]}
        onSelect={(id) => {
          if (id === 'adjust') adjustRoute();
          else if (id === 'recalc') recalcFromHere();
          else if (id === 'back') backToStart();
          else if (id === 'backOff') {
            setBackRoute(null);
            reloadGuide();
          } else if (id === 'remove') removeGuide();
        }}
        onClose={() => setGuideSheet(false)}
      />

      {busy && !guide && (
        <View pointerEvents="none" style={[styles.notes, { top: insets.top + 12 }]}>
          <View style={[styles.pill, { backgroundColor: c.surface }, shadow]}>
            <Text style={{ color: c.text, fontWeight: '600', fontSize: 13 }}>{busy}</Text>
          </View>
        </View>
      )}

      <PlaceSheet
        visible={goalSheet}
        title={guide ? 'Weiteres Ziel hinzufügen' : 'Ziel hinzufügen'}
        near={near}
        hint="Tipp: Lange auf die Karte drücken, um einen beliebigen Punkt als Ziel zu wählen."
        quick={[
          ...(recording || guide ? [{ key: 'start', icon: Undo2, name: 'Zurück zum Start', detail: startInfo, onPress: () => { closeGoalSheet(); goBackToStart(); } }] : []),
          home
            ? {
                key: 'zuhause', icon: House, name: 'Zuhause',
                detail: [home.name, near && `${distanceParts(haversine(near[1], near[0], home.lat, home.lon)).join(' ')} Luftlinie`].filter(Boolean).join(' · '),
                onPress: () => chooseGoal([home.lon, home.lat], 'Zuhause'),
              }
            : { key: 'zuhause', icon: House, name: 'Zuhause festlegen', detail: 'Danach mit einem Tipp als Ziel wählen', onPress: editHome },
        ]}
        onPick={(p: Place) => chooseGoal([p.lon, p.lat], p.name)}
        onClose={closeGoalSheet}
      />

      <HomeSheet visible={homeSheet} near={near} onClose={() => setHomeSheet(false)} onSaved={homeSaved} />

      <LocationSheet visible={locationSheet} onClose={() => setLocationSheet(false)} />

      {/* Mit Vorlage und offenem Menü ist zwischen Vorlage und Kartenknöpfen kein Platz */}
      {recording && !(busy && !guide) && !(guide && stage === 2) && (
        <View pointerEvents="box-none" style={[styles.notes, { top: insets.top + (guide ? (nav || busy ? 84 : 64) : 12) }]}>
          {freshPeak && (
            <Pressable
              onPress={() => setPeakSheet(true)}
              accessibilityRole="button"
              accessibilityLabel="Erreichte Gipfel anzeigen"
              style={[styles.pill, { backgroundColor: c.surface }, shadow]}
            >
              <PeakPin size={22} />
              <Text style={{ flexShrink: 1, color: c.text, fontWeight: '700', fontSize: 15 }} numberOfLines={1}>{`Gipfel erreicht: ${freshPeak.name}`}</Text>
            </Pressable>
          )}
          {standing && (
            <View style={[styles.pill, { backgroundColor: c.surface }, shadow]}>
              <Pause size={14} color={c.accent} />
              <Text style={{ color: c.text, fontWeight: '600', fontSize: 13 }}>Auto-Pause · Bewegungszeit steht</Text>
            </View>
          )}
        </View>
      )}

      <OptionSheet
        visible={markerSheet}
        title="Markierung setzen"
        value=""
        options={MARKER_KINDS.map((k) => ({ id: k.id, label: `${k.emoji}  ${k.label}` }))}
        onSelect={(kind) => {
          const st = getRecordingState();
          if (!st) return;
          const p = lastPoint(st.tourId);
          if (!p) {
            Alert.alert('Noch kein Standort', 'Warte kurz, bis der erste GPS-Punkt da ist.');
            return;
          }
          addMarker({ tour_id: st.tourId, t: Date.now(), lat: p.lat, lon: p.lon, kind, note: null });
          refresh();
        }}
        onClose={() => setMarkerSheet(false)}
      />

      <SwipeSheet
        stage={recording ? stage : stage === 2 ? 2 : 1}
        onStage={setStage}
        onHeight={setSheetH}
        style={{ left: FLOAT_GAP, right: FLOAT_GAP, bottom: barSpace + 8 }}
        upper={recording && (
          <View onLayout={(e) => setPageWidth(e.nativeEvent.layout.width)}>
            {pageWidth > 0 && (
              <ScrollView
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / pageWidth))}
              >
                {pages.map((values, i) => (
                  <View key={i} style={[styles.page, { width: pageWidth }]}>
                    {values.map((v) => (
                      <View key={v.label} style={styles.cell}>
                        <Text style={styles.valueRow} numberOfLines={1} adjustsFontSizeToFit>
                          <Text style={[styles.value, { color: c.text }]}>{v.parts[0]}</Text>
                          <Text style={[styles.unit, { color: c.text }]}> {v.parts[1]}</Text>
                        </Text>
                        <Text style={[styles.label, { color: c.muted }]}>{v.label}</Text>
                      </View>
                    ))}
                  </View>
                ))}
                <View style={{ width: pageWidth, justifyContent: 'center' }}>
                  {profile.filter((p) => p.ele != null).length > 1 ? (
                    <ProfileChart data={profile.map((p) => ({ x: p.d, y: p.ele }))} unit="m" color={c.elevation} height={96} />
                  ) : (
                    <Text style={[styles.label, { color: c.muted }]}>Höhenprofil erscheint nach den ersten Metern</Text>
                  )}
                </View>
              </ScrollView>
            )}
            <View style={styles.dots}>
              {[...pages, null].map((_, i) => (
                <View key={i} style={[styles.dot, { backgroundColor: i === page ? c.accent : c.line }]} />
              ))}
            </View>
          </View>
        )}
        menu={(
          <View style={[styles.menu, { borderTopColor: c.line }]}>
            <MenuRow icon={RouteIcon} label="Tour verwalten" onPress={() => setTourMenu(true)} />
            {hasPermission && <MenuRow icon={Flag} label={guide ? 'Weiteres Ziel hinzufügen' : 'Ziel hinzufügen'} onPress={openGoalSheet} />}
            <MenuRow icon={MapPin} label="Mein Standort" onPress={() => setLocationSheet(true)} />
            {recording && <MenuRow icon={MapPinPlus} label="Markierung setzen" onPress={() => setMarkerSheet(true)} />}
            {recording && <MenuRow icon={Mountain} label={`Erreichte Gipfel (${reached.length})`} onPress={() => setPeakSheet(true)} />}
            <MenuRow icon={Settings} label="Ansagen und Hinweise" onPress={() => setMoreSettings(true)} />
          </View>
        )}
      >
        {recording ? (
          <View style={[styles.fixed, { backgroundColor: c.surface2 }]}>
            <View style={styles.timeRow}>
              {/* gleiche Spalten wie „Pause“ und „Beenden“ darunter, der Pfeil liegt am Rand darüber */}
              <View style={styles.timeCell}>
                <Text style={[styles.time, { color: c.text }]}>{clock(stats?.movingTime ?? 0)}</Text>
                <Text style={[styles.label, { color: c.muted }]}>Bewegungszeit</Text>
              </View>
              <View style={styles.timeCell}>
                <Text style={[styles.time, { color: c.text }]}>{clock(stats?.totalTime ?? 0)}</Text>
                <Text style={[styles.label, { color: c.muted }]}>Gesamtzeit</Text>
              </View>
              <RoundButton variant="surface" style={styles.fold} icon={stage === 0 ? ChevronUp : ChevronDown} label={stage === 0 ? 'Werte aufklappen' : 'Fenster zuklappen'} onPress={() => setStage(stage === 0 ? 1 : 0)} />
            </View>
            <View style={styles.buttons}>
              {/* wie bei Komoot: „Fortsetzen“ zeigt schon, dass pausiert ist */}
              <Button
                style={{ flex: 1 }}
                variant={rec?.paused ? 'primary' : 'dark'}
                icon={rec?.paused ? Play : Pause}
                title={rec?.paused ? 'Fortsetzen' : 'Pause'}
                onPress={onPauseToggle}
              />
              <Button style={{ flex: 1 }} variant="danger" icon={Square} title="Beenden" onPress={onStop} />
            </View>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingTop: 2 }}>
            <View style={{ flex: 1 }}>
              <SportPicker sports={sports} value={sport} onChange={setSport} compact />
            </View>
            <Button style={{ flex: 1 }} icon={Play} title="Starten" onPress={onStart} />
          </View>
        )}
      </SwipeSheet>

      <OptionSheet
        visible={tourMenu}
        title="Tour verwalten"
        value=""
        options={[
          { id: 'plan', label: 'Tour planen', icon: <Signpost size={22} color={c.text} /> },
          { id: 'open', label: 'Gespeicherte Tour öffnen', icon: <RouteIcon size={22} color={c.text} /> },
          ...(guide ? [
            { id: 'adjust', label: 'Route anpassen', icon: <Navigation size={22} color={c.text} /> },
            { id: 'recalc', label: 'Ab hier neu berechnen', icon: <Navigation size={22} color={c.text} /> },
            { id: 'remove', label: 'Vorlage entfernen', icon: <X size={22} color={c.text} /> },
          ] : []),
        ]}
        onSelect={(id) => {
          if (id === 'plan') router.navigate('/planen');
          else if (id === 'open') router.navigate('/profil');
          else if (id === 'adjust') adjustRoute();
          else if (id === 'recalc') recalcFromHere();
          else if (id === 'remove') removeGuide();
        }}
        onClose={() => setTourMenu(false)}
      />

      <BottomSheet visible={moreSettings} title="Ansagen und Hinweise" onClose={() => setMoreSettings(false)}>
        <RecordingSettings short />
        <Button
          style={{ marginTop: 14 }}
          variant="secondary"
          icon={Settings}
          title="Alle Einstellungen"
          onPress={() => {
            setMoreSettings(false);
            router.navigate('/einstellungen');
          }}
        />
      </BottomSheet>

      <BottomSheet visible={peakSheet && recording} title="Erreichte Gipfel" onClose={() => setPeakSheet(false)}>
        {reached.map((p) => (
          <SheetRow
            key={p.id}
            icon={<PeakPin />}
            label={p.name}
            right={<Text style={{ fontSize: 15, color: c.muted }}>{[p.ele != null && meters(p.ele), clockTime(p.t)].filter(Boolean).join(' · ')}</Text>}
          />
        ))}
        <Text style={{ fontSize: 15, lineHeight: 21, color: c.muted, paddingVertical: 12 }}>
          {reached.length ? 'Diese Gipfel stehen später auch in der gespeicherten Tour.' : 'Noch kein Gipfel erreicht.'}
          {` Ein Gipfel zählt, sobald du näher als ${PEAK_RADIUS} m herankommst.`}
        </Text>
      </BottomSheet>
    </View>
  );
}

function MenuRow({ icon: Icon, label, onPress }: { icon: typeof Play; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.menuRow, { opacity: pressed ? 0.6 : 1 }]}>
      <Icon size={22} color={c.text} />
      <Text style={{ flex: 1, fontSize: 17, color: c.text }} numberOfLines={1}>{label}</Text>
      <ChevronRight size={20} color={c.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  menu: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 8 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13, paddingHorizontal: 6 },
  guideChip: {
    position: 'absolute', left: FLOAT_GAP, right: FLOAT_GAP, gap: 2,
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.card,
  },
  guideRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  notes: { position: 'absolute', left: FLOAT_GAP, right: FLOAT_GAP, gap: 8, alignItems: 'center' },
  pill: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill },
  page: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 4 },
  cell: { width: '50%', alignItems: 'center', paddingHorizontal: 2 },
  valueRow: { textAlign: 'center' },
  value: { fontSize: 21, fontWeight: '700', letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 12, fontWeight: '500' },
  label: { fontSize: 12, textAlign: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 4 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  fixed: { borderRadius: radius.card, padding: 10, gap: 6 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  timeCell: { flex: 1, alignItems: 'center' },
  fold: { position: 'absolute', right: 0 },
  time: { fontSize: 22, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  buttons: { flexDirection: 'row', gap: 10 },
});
