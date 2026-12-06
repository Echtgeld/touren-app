import { Camera, type CameraRef, GeoJSONSource, Layer, Map, Marker as MapMarker } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Expand, Navigation, Save, Share2, Trash, Undo2 } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapRoundButton, MapTypeButton } from '@/components/MapTypeButton';
import { ProfileChart } from '@/components/ProfileChart';
import { SportPicker } from '@/components/SportPicker';
import { Button, ValueGrid } from '@/components/ui';
import { deletePlan, getLastSport, getPlan, getSport, listSports, listTours, savePlan, setSetting } from '@/lib/db';
import { duration, km, meters } from '@/lib/format';
import { haversine } from '@/lib/geo';
import { sharePlanGpx } from '@/lib/importExport';
import { brouterProfile, brouterRoute, type LngLat, type RouteResult, straightRoute } from '@/lib/routing';
import { radius, shadow, useColors } from '@/theme/colors';
import { useMapType } from '@/theme/map';

const FALLBACK: LngLat = [10.3, 47.55];

/** Tour planen: Punkte auf die Karte tippen, die App sucht den Weg dazwischen */
export default function PlanEditor() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { mapStyle } = useMapType();
  const { id } = useLocalSearchParams<{ id: string }>();
  const existing = useMemo(() => (id && id !== 'neu' ? getPlan(Number(id)) : null), [id]);
  const sports = useMemo(() => listSports(), []);
  const [planId, setPlanId] = useState<number | null>(existing?.id ?? null);
  const [name, setName] = useState(existing?.name ?? '');
  const [sport, setSport] = useState<string>(existing?.sport ?? getLastSport() ?? sports[0]?.id ?? 'wandern');
  const [points, setPoints] = useState<LngLat[]>(existing ? JSON.parse(existing.waypoints) : []);
  const [follow, setFollow] = useState(existing ? existing.routed === 1 : true);
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [center, setCenter] = useState<LngLat | null>(null);
  const cameraRef = useRef<CameraRef>(null);
  // Tippen auf einen Wegpunkt soll keinen neuen Punkt setzen: kurz warten, ob ein Wegpunkt getroffen wurde
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markerHit = useRef(0);

  // Startansicht: vorhandene Planung, sonst aktueller Standort, sonst Start der letzten Tour
  useEffect(() => {
    if (existing) return;
    (async () => {
      try {
        const pos = await Location.getLastKnownPositionAsync();
        if (pos) return setCenter([pos.coords.longitude, pos.coords.latitude]);
      } catch {
        // kein Standort
      }
      const t = listTours()[0];
      const first = t?.line ? (JSON.parse(t.line)[0] as LngLat) : null;
      setCenter(first ?? FALLBACK);
    })();
  }, [existing]);

  const kind = brouterProfile(getSport(sport)?.icon);

  // Route neu berechnen, sobald sich Punkte, Sportart oder „Wegen folgen“ ändern
  useEffect(() => {
    if (points.length < 2) {
      setRoute(null);
      setError(null);
      return;
    }
    if (!follow) {
      setRoute(straightRoute(points, kind.kind));
      setError(null);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        setRoute(await brouterRoute(points, kind.profile, kind.kind, ctrl.signal));
        setError(null);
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
  }, [points, follow, kind.profile, kind.kind]);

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

  function addPoint(p: LngLat) {
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => {
      pending.current = null;
      if (Date.now() - markerHit.current < 600) return;
      setPoints((list) => [...list, p]);
      setDirty(true);
    }, 180);
  }

  function removePoint(i: number) {
    markerHit.current = Date.now();
    if (pending.current) {
      clearTimeout(pending.current);
      pending.current = null;
    }
    Alert.alert(`Punkt ${i + 1} entfernen?`, undefined, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Entfernen',
        style: 'destructive',
        onPress: () => {
          setPoints((list) => list.filter((_, k) => k !== i));
          setDirty(true);
        },
      },
    ]);
  }

  function save(then?: (id: number) => void) {
    if (!route || points.length < 2) return;
    const doSave = (n: string) => {
      const nid = savePlan(planId, {
        name: n,
        sport,
        waypoints: JSON.stringify(points),
        line: JSON.stringify(route.line),
        routed: route.routed ? 1 : 0,
        distance: route.distance,
        ascent: route.ascent,
        descent: route.descent,
        duration: route.duration,
      });
      setPlanId(nid);
      setName(n);
      setDirty(false);
      then?.(nid);
    };
    if (name) return doSave(name);
    Alert.prompt('Name der Tour', undefined, (v) => doSave(v?.trim() || `Geplante Tour ${new Date().toLocaleDateString('de-DE')}`), 'plain-text', '');
  }

  function follow_() {
    save((nid) => {
      setSetting('guideTour', `p:${nid}`);
      router.navigate('/');
    });
  }

  const marker = (i: number) => (i === 0 ? 'A' : i === points.length - 1 && points.length > 1 ? 'B' : String(i + 1));

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: name || 'Tour planen',
          headerRight: () =>
            planId ? (
              <Pressable
                hitSlop={10}
                onPress={() =>
                  Alert.alert('Planung löschen?', undefined, [
                    { text: 'Abbrechen', style: 'cancel' },
                    { text: 'Löschen', style: 'destructive', onPress: () => { deletePlan(planId); router.back(); } },
                  ])
                }
              >
                <Trash size={22} color={c.text} />
              </Pressable>
            ) : null,
        }}
      />
      <View style={{ flex: 1 }}>
        <Map style={StyleSheet.absoluteFill} mapStyle={mapStyle} logo={false} onPress={(e) => addPoint(e.nativeEvent.lngLat as LngLat)}>
          {existing && bbox ? (
            <Camera ref={cameraRef} initialViewState={{ bounds: bbox, padding: { top: 60, bottom: 60, left: 50, right: 70 } }} />
          ) : center ? (
            <Camera ref={cameraRef} initialViewState={{ center, zoom: 12 }} />
          ) : (
            <Camera ref={cameraRef} />
          )}
          {route && (
            <GeoJSONSource id="plan" data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.line.map((p) => [p[0], p[1]]) } }}>
              <Layer id="plan-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#ffffff', 'line-width': 8 }} />
              <Layer
                id="plan-line"
                type="line"
                layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                paint={{ 'line-color': '#2F6FDE', 'line-width': 5, ...(route.routed ? {} : { 'line-dasharray': [1.5, 1.2] }) }}
              />
            </GeoJSONSource>
          )}
          {points.map((p, i) => (
            <MapMarker key={`${i}-${p[0]}-${p[1]}`} id={`wp${i}`} lngLat={p} onPress={() => removePoint(i)}>
              <View style={[styles.wp, { backgroundColor: i === 0 ? c.accent : i === points.length - 1 ? '#E8642C' : '#2F6FDE' }]}>
                <Text style={styles.wpText}>{marker(i)}</Text>
              </View>
            </MapMarker>
          ))}
        </Map>
        <MapTypeButton style={{ position: 'absolute', top: 12, right: 12 }} />
        {bbox && (
          <MapRoundButton
            icon={Expand}
            label="Ganze Tour zeigen"
            style={{ position: 'absolute', top: 68, right: 12 }}
            onPress={() => cameraRef.current?.fitBounds(bbox, { padding: { top: 60, bottom: 60, left: 50, right: 70 }, duration: 500 })}
          />
        )}
        {points.length === 0 && (
          <Text style={[styles.hint, { backgroundColor: c.surface, color: c.text }, shadow]}>Tippe auf die Karte, um Start und Ziel zu setzen</Text>
        )}
        {busy && (
          <View style={[styles.busy, { backgroundColor: c.surface }, shadow]}>
            <ActivityIndicator color={c.accent} />
          </View>
        )}
      </View>

      <View style={[styles.panel, { backgroundColor: c.surface, paddingBottom: insets.bottom + 10 }, shadow]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <SportPicker sports={sports} value={sport} onChange={(s) => { setSport(s); setDirty(true); }} compact />
          </View>
          <View style={{ alignItems: 'center' }}>
            <Switch value={follow} trackColor={{ true: c.accent }} onValueChange={(v) => { setFollow(v); setDirty(true); }} />
            <Text style={{ fontSize: 11, color: c.muted }}>Wegen folgen</Text>
          </View>
        </View>
        {error && <Text style={{ fontSize: 13, color: c.danger }}>{error}</Text>}
        {route && (
          <ValueGrid
            columns={2}
            items={[
              { label: 'Zeit (geschätzt)', value: duration(route.duration) },
              { label: 'Distanz', value: km(route.distance) },
              { label: 'Aufstieg', value: route.routed ? meters(route.ascent) : '–' },
              { label: 'Abstieg', value: route.routed ? meters(route.descent) : '–' },
            ]}
          />
        )}
        {profile.filter((p) => p.y != null).length > 1 && <ProfileChart data={profile} unit="m" color={c.accent} height={80} />}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            style={{ flex: 1, paddingVertical: 11 }}
            variant="secondary"
            icon={Undo2}
            title="Zurück"
            onPress={() => {
              setPoints((list) => list.slice(0, -1));
              setDirty(true);
            }}
          />
          <Button style={{ flex: 1, paddingVertical: 11 }} variant="secondary" icon={Save} title={dirty || !planId ? 'Speichern' : 'Gespeichert'} onPress={() => save()} />
        </View>
        {planId && route && (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button style={{ flex: 1, paddingVertical: 11 }} icon={Navigation} title="Nachfahren" onPress={follow_} />
            <Button style={{ flex: 1, paddingVertical: 11 }} variant="secondary" icon={Share2} title="GPX" onPress={() => save((nid) => sharePlanGpx(nid))} />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wp: { minWidth: 26, height: 26, borderRadius: 13, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  wpText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  hint: { position: 'absolute', top: 16, left: 16, right: 70, fontSize: 14, fontWeight: '600', paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.m, overflow: 'hidden' },
  busy: { position: 'absolute', top: 16, alignSelf: 'center', padding: 10, borderRadius: 20 },
  panel: { padding: 12, gap: 10, borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l },
});
