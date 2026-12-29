import { type CameraRef, type MapRef, UserLocation } from '@maplibre/maplibre-react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Download, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Keyboard, type KeyboardEvent, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppMap } from '@/components/AppMap';
import { AreaFrame, type Frame } from '@/components/AreaFrame';
import { MapCamera } from '@/components/MapCamera';
import { MapHint } from '@/components/MapHint';
import { LocateButton, MapRoundButton, PeakButton } from '@/components/MapTypeButton';
import { type PeakArea, peakArea, PeakLayer } from '@/components/PeakLayer';
import { RegionLayer } from '@/components/RegionLayer';
import { Button, BUTTON_HEIGHT } from '@/components/ui';
import type { Box } from '@/lib/mapFit';
import { alertCovered, estimateMb, OFFLINE_STYLE, regionFrames, regionWith, saveRegion, sizeText, useRegions } from '@/lib/offline';
import type { PeakVisit } from '@/lib/peaks';
import { usePeakSwitch } from '@/lib/peakSwitch';
import { currentPosition, startCenter } from '@/lib/position';
import { useAppActive } from '@/lib/useAppActive';
import { FLOAT_GAP, floatPanel, MAP_BUTTON, mapTop, radius, shadow, useColors } from '@/theme/colors';

const NONE: PeakVisit[] = [];
/** Größte Vergrößerung der Schrift, wie bei den Knöpfen */
const FONT = 1.2;
/** Größere Bereiche laden sehr lange */
const MAX_MB = 300;
/** Rand links vom Rahmen */
const SIDE = 28;
/** Unter dem Rahmen bleiben Quellenangabe und Maßstab frei */
const BELOW = 44;

const merc = (lat: number) => Math.asinh(Math.tan((lat * Math.PI) / 180));
const unmerc = (y: number) => (Math.atan(Math.sinh(y)) * 180) / Math.PI;

/** Bereich unter dem Rahmen. Die Karte lässt sich hier nicht drehen, deshalb reicht der sichtbare Ausschnitt. */
function boxUnder(f: Frame, [w, s, e, n]: Box, size: { w: number; h: number }): Box {
  const lon = (x: number) => w + (x / size.w) * (e - w);
  const top = merc(n);
  const lat = (y: number) => unmerc(top - (y / size.h) * (top - merc(s)));
  return [lon(f.l), lat(f.b), lon(f.r), lat(f.t)];
}

/** Neue Offline-Karte: Bereich mit einem Rahmen wählen, benennen und laden */
export default function NewRegion() {
  const appActive = useAppActive();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ lon?: string; lat?: string; zoom?: string }>();
  const cameraRef = useRef<CameraRef>(null);
  const mapRef = useRef<MapRef>(null);
  const { regions, reload } = useRegions();
  const peaks = usePeakSwitch('auswahl');
  const [area, setArea] = useState<PeakArea | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const sig = regions.map((r) => `${r.id}|${r.name}|${r.bounds.join()}`).join('\n');
  const all = useMemo(() => regionFrames(regions), [sig]); // eslint-disable-line react-hooks/exhaustive-deps

  // Start: dort, wo die Karte auf der Seite davor stand. Ganz Deutschland wäre für eine Region zu groß.
  const [start, setStart] = useState<{ center: [number, number]; zoom: number } | null>(
    () => (params.lon && params.lat && Number(params.zoom) >= 7 ? { center: [Number(params.lon), Number(params.lat)], zoom: Math.max(8.5, Number(params.zoom)) } : null),
  );
  useEffect(() => {
    if (!start) startCenter(currentPosition()).then((center) => setStart((x) => x ?? { center, zoom: 9.5 }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Im Hintergrund wird die Karte entfernt und danach hier wieder geöffnet
  const lastView = useRef<{ center: [number, number]; zoom: number } | null>(null);

  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [panelH, setPanelH] = useState(0);
  // Gemessen, weil der Hinweis mit der Systemschrift wächst und sonst die oberen Ecken verdeckt
  const [hintH, setHintH] = useState(0);
  const [view, setView] = useState<Box | null>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const top = mapTop(insets.top);
  const hintTop = top + MAP_BUTTON + 10;
  const limits: Frame | null = size && panelH && hintH ? {
    l: 14,
    t: hintTop + hintH + 16,
    // rechts stehen die Kartenknöpfe
    r: size.w - FLOAT_GAP - MAP_BUTTON - 16,
    b: size.h - FLOAT_GAP - panelH - BELOW,
  } : null;
  useEffect(() => {
    if (frame || !limits) return;
    const width = limits.r - SIDE;
    setFrame({ l: SIDE, t: limits.t, r: limits.r, b: Math.min(limits.b, limits.t + width * 1.3) });
  }, [frame, limits]);

  // Tastatur: Fenster rutscht darüber, die Karte zoomt so, dass derselbe Bereich im Rest Platz hat.
  // `held` ist der Stand davor, bis die Tastatur wieder zu ist zählt dieser Bereich.
  const [keyboard, setKeyboard] = useState(0);
  const [held, setHeld] = useState<{ frame: Frame; box: Box } | null>(null);
  const box = held?.box ?? (frame && view && size ? boxUnder(frame, view, size) : null);
  const fitFrame = (b: Box, f: Frame) => {
    if (size) cameraRef.current?.fitBounds(b, { padding: { top: f.t, left: f.l, right: size.w - f.r, bottom: size.h - f.b }, duration: 250, easing: 'ease' });
    setFrame(f);
  };
  const onKeyboard = useRef((_height: number) => {});
  onKeyboard.current = (height) => {
    setKeyboard(height);
    if (!height) {
      if (held) fitFrame(held.box, held.frame);
      setHeld(null);
      return;
    }
    const base = held ?? (frame && box ? { frame, box } : null);
    if (!base || !size) return;
    setHeld(base);
    const { l, t, r, b } = base.frame;
    const y0 = top + MAP_BUTTON + 12;
    const y1 = size.h - height - 8 - panelH - 14;
    const k = Math.min(1, Math.max(0.2, (y1 - y0) / (b - t)));
    const w = (r - l) * k;
    const h = (b - t) * k;
    const x = (size.w - w) / 2;
    const y = y0 + Math.max(0, (y1 - y0 - h) / 2);
    fitFrame(base.box, { l: x, t: y, r: x + w, b: y + h });
  };
  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', (e: KeyboardEvent) => onKeyboard.current(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardWillHide', () => onKeyboard.current(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const mb = box ? estimateMb(box) : 0;
  const tooBig = mb > MAX_MB;
  const covered = box ? regionWith(box, regions) : null;
  const info = !box ? ' ' : tooBig ? 'Bereich zu groß, bitte weiter hineinzoomen' : covered ? `Schon offline in „${covered.name}“` : null;

  async function download() {
    if (!frame || !size || busy) return;
    // Die Karte kann noch ausrollen: den Ausschnitt jetzt frisch lesen
    const now = held ? null : ((await mapRef.current?.getBounds()) as Box | undefined);
    const bounds = held?.box ?? (now ? boxUnder(frame, now, size) : box);
    if (!bounds) return;
    Keyboard.dismiss();
    setBusy(true);
    try {
      const hit = regionWith(bounds, await reload());
      if (hit) return alertCovered(hit);
      if (estimateMb(bounds) > MAX_MB) return Alert.alert('Bereich zu groß', 'Bitte zoome weiter hinein oder zieh den Rahmen kleiner.');
      await saveRegion(name.trim() || `Region ${new Date().toLocaleDateString('de-DE')}`, bounds);
      router.back();
    } catch (e) {
      Alert.alert('Offline-Karte nicht möglich', String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {/* Zurück nur über das X: Beim Ziehen der linken Ecken würde sonst die ganze Seite mitwischen */}
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      {appActive && start && (
        <AppMap
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          mapStyle={OFFLINE_STYLE}
          cameraRef={cameraRef}
          touchRotate={false}
          touchPitch={false}
          bare={keyboard > 0}
          overlay={frame && limits && <AreaFrame frame={frame} limits={limits} fixed={!!held} onChange={setFrame} />}
          controlsTop={hintTop}
          controlsBottom={FLOAT_GAP + panelH + 8}
          controls={[<PeakButton key="gipfel" peaks={peaks} />, <LocateButton key="ort" cameraRef={cameraRef} onShow={() => {}} />]}
          onRegionDidChange={(e) => {
            // Vorher auslesen: Am iPhone ist e.nativeEvent schon leer, wenn setArea rechnet
            const { bounds, zoom, center } = e.nativeEvent;
            lastView.current = { center: center as [number, number], zoom };
            setView(bounds as Box);
            setArea((prev) => peakArea(prev, bounds as PeakArea['bounds'], zoom));
          }}
        >
          <PeakLayer mode={peaks.mode} area={area} reached={NONE} />
          <MapCamera ref={cameraRef} initialViewState={lastView.current ?? start} />
          <UserLocation />
          <RegionLayer all={all} />
        </AppMap>
      )}
      {/* Beim Tippen schließt ein Tipp auf die Karte die Tastatur */}
      {keyboard > 0 && <Pressable accessibilityLabel="Tastatur schließen" style={StyleSheet.absoluteFill} onPress={() => Keyboard.dismiss()} />}

      <MapRoundButton icon={X} label="Abbrechen" onPress={() => router.back()} style={{ position: 'absolute', top, left: FLOAT_GAP }} />
      {!keyboard && (
        <View pointerEvents="none" onLayout={(e) => setHintH(Math.round(e.nativeEvent.layout.height))} style={{ position: 'absolute', top: hintTop, left: FLOAT_GAP, right: FLOAT_GAP }}>
          <MapHint ask text="Ecken oder Karte ziehen" />
        </View>
      )}

      <View
        style={[styles.panel, { backgroundColor: c.surface }, shadow, keyboard > 0 && { bottom: keyboard + 8, borderBottomLeftRadius: radius.l, borderBottomRightRadius: radius.l }]}
        onLayout={(e) => setPanelH(Math.round(e.nativeEvent.layout.height))}
      >
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Name der Region, z. B. Allgäu"
          placeholderTextColor={c.muted}
          accessibilityLabel="Name der Region"
          returnKeyType="done"
          maxFontSizeMultiplier={FONT}
          style={[styles.input, { backgroundColor: c.surface2, color: c.text }]}
        />
        <Text maxFontSizeMultiplier={FONT} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ fontSize: 13, lineHeight: 18, color: c.muted, textAlign: 'center' }}>
          {info ?? (
            <>
              Karte „Standard“ · <Text style={{ fontWeight: '600', color: c.text }}>{sizeText(box!)} · etwa {Math.round(mb)} MB</Text>
            </>
          )}
        </Text>
        <Button icon={Download} title="Herunterladen" disabled={!box || tooBig || busy} onPress={download} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { ...floatPanel, padding: 16, gap: 10 },
  input: { height: BUTTON_HEIGHT, borderRadius: BUTTON_HEIGHT / 2, paddingHorizontal: 16, paddingVertical: 0, fontSize: 15 },
});
