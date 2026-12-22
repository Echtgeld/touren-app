import { type CameraRef, Map, type MapProps, type MapRef } from '@maplibre/maplibre-react-native';
import { Info, Minus, Plus } from 'lucide-react-native';
import { Children, type ReactNode, type Ref, type RefObject, useImperativeHandle, useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { MapRoundButton } from '@/components/MapTypeButton';
import { IS_WEB, usePcLayout } from '@/lib/platform';
import { FLOAT_GAP, MAP_BUTTON, mapShadow, useColors } from '@/theme/colors';

type Props = Omit<MapProps, 'ref' | 'logo' | 'compass' | 'compassPosition' | 'compassHiddenFacingNorth' | 'scaleBar' | 'scaleBarPosition' | 'attribution' | 'attributionPosition' | 'onRegionIsChanging'> & {
  ref?: Ref<MapRef>;
  cameraRef: RefObject<CameraRef | null>;
  /** Runde Knöpfe dieser Karte von oben nach unten, sie stehen unten rechts zwischen Kompass und Maßstab */
  controls?: ReactNode;
  /** Abstand der Knöpfe zum unteren Rand, z. B. über einem schwebenden Fenster */
  controlsBottom?: number;
  /** Platz, der oben frei bleibt. Reicht die Höhe nicht für alle Knöpfe, stehen sie in zwei Spalten */
  controlsTop?: number;
  /** Kompass angetippt. Ohne Angabe dreht die Karte einfach nach Norden */
  onNorth?: (turn: () => void) => void;
};

type MapView = { center: number[]; zoom: number; bearing: number };

/** Aktueller Ausschnitt. Nur Maßstab und Kompass zeichnen sich beim Bewegen neu, nicht die ganze Karte. */
function createView() {
  let view: MapView | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => view,
    set: (v: MapView) => {
      view = v;
      listeners.forEach((l) => l());
    },
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
type ViewStore = ReturnType<typeof createView>;

const GAP = 8;
const SCALE_HEIGHT = 27;

/**
 * Karte mit Knöpfen, Kompass und Maßstab, auf jeder Seite gleich angeordnet: alles unten rechts,
 * die Quellenangabe (i) unten links. Kompass und i sind eigene Knöpfe, weil MapLibre seine eigenen
 * am sicheren Bereich des iPhones ausrichtet und sie sonst verschoben zu den anderen stehen.
 */
export function AppMap({ ref, cameraRef, controls, controlsBottom = FLOAT_GAP, controlsTop = GAP, onNorth, onRegionDidChange, ...props }: Props) {
  const c = useColors();
  const pc = usePcLayout();
  const map = useRef<MapRef>(null);
  useImperativeHandle(ref, () => map.current!);
  const [view] = useState(createView);
  const [height, setHeight] = useState(0);

  const north = () => cameraRef.current?.setStop({ bearing: 0, duration: 300, easing: 'ease' });
  const zoomBy = (d: number) => cameraRef.current?.zoomTo((view.get()?.zoom ?? 10) + d, { duration: 250 });
  const items: ReactNode[] = [
    <Compass key="kompass" view={view} onPress={() => (onNorth ? onNorth(north) : north())} />,
    ...Children.toArray(controls),
    // Mit der Maus gibt es kein Zoomen mit zwei Fingern
    ...(pc
      ? [
          <MapRoundButton key="plus" icon={Plus} label="Vergrößern" onPress={() => zoomBy(1)} />,
          <MapRoundButton key="minus" icon={Minus} label="Verkleinern" onPress={() => zoomBy(-1)} />,
        ]
      : []),
  ];
  const room = height - controlsTop - controlsBottom - SCALE_HEIGHT;
  const perColumn = height ? Math.max(1, Math.floor(room / (MAP_BUTTON + GAP))) : items.length;
  const columns: ReactNode[][] = [];
  for (let end = items.length; end > 0; end -= perColumn) columns.unshift(items.slice(Math.max(0, end - perColumn), end));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      <Map
        {...props}
        ref={map}
        logo={false}
        compass={false}
        attribution={IS_WEB}
        attributionPosition={{ bottom: controlsBottom, left: FLOAT_GAP }}
        onRegionIsChanging={(e) => view.set(e.nativeEvent)}
        onRegionDidChange={(e) => {
          view.set(e.nativeEvent);
          onRegionDidChange?.(e);
        }}
      />
      {!IS_WEB && (
        <Pressable
          accessibilityLabel="Quellen der Karte"
          hitSlop={8}
          onPress={() => map.current?.showAttribution()}
          style={[styles.info, { bottom: controlsBottom, backgroundColor: c.mapButton, borderColor: c.mapButtonBorder }, mapShadow]}
        >
          <Info size={16} color={c.text} />
        </Pressable>
      )}
      <View pointerEvents="box-none" style={[styles.corner, { bottom: controlsBottom }]}>
        <View pointerEvents="box-none" style={styles.columns}>
          {columns.map((col, i) => (
            <View key={i} pointerEvents="box-none" style={{ gap: GAP }}>{col}</View>
          ))}
        </View>
        <MapScale view={view} />
      </View>
    </View>
  );
}

/** Zeigt nach Norden, Antippen dreht die Karte wieder nach Norden */
function Compass({ view, onPress }: { view: ViewStore; onPress: () => void }) {
  const c = useColors();
  const bearing = useSyncExternalStore(view.subscribe, () => Math.round(view.get()?.bearing ?? 0));
  return (
    <Pressable accessibilityLabel="Karte nach Norden drehen" onPress={onPress} style={[styles.compass, { backgroundColor: c.mapButton, borderColor: c.mapButtonBorder }, mapShadow]}>
      <View style={{ transform: [{ rotate: `${-bearing}deg` }] }}>
        <Svg width={26} height={26} viewBox="0 0 26 26">
          <Path d="M13 2 L17.5 13 H8.5 Z" fill="#E03131" />
          <Path d="M13 24 L17.5 13 H8.5 Z" fill={c.muted} />
        </Svg>
      </View>
    </Pressable>
  );
}

const MAX_WIDTH = 72;

/** Größte runde Strecke (1, 2 oder 5 × 10ⁿ), die in den Maßstab passt */
function scaleFor({ center, zoom }: MapView) {
  const perPoint = (40_075_016.686 * Math.cos((center[1] * Math.PI) / 180)) / (512 * 2 ** zoom);
  const max = perPoint * MAX_WIDTH;
  const base = 10 ** Math.floor(Math.log10(max));
  const m = [5, 2, 1].map((f) => f * base).find((v) => v <= max) ?? base;
  return `${m >= 1000 ? `${(m / 1000).toLocaleString('de-DE')} km` : `${m.toLocaleString('de-DE')} m`}|${Math.round(m / perPoint)}`;
}

function MapScale({ view }: { view: ViewStore }) {
  const scale = useSyncExternalStore(view.subscribe, () => {
    const v = view.get();
    return v ? scaleFor(v) : '';
  });
  const [label, width] = scale.split('|');
  return (
    <View pointerEvents="none" style={[styles.scale, !scale && { opacity: 0 }]}>
      <Text style={styles.label} allowFontScaling={false} numberOfLines={1}>{label}</Text>
      <View style={[styles.bar, { width: Number(width) || 0 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  corner: { position: 'absolute', right: FLOAT_GAP, alignItems: 'flex-end', gap: GAP },
  columns: { flexDirection: 'row', alignItems: 'flex-end', gap: GAP },
  compass: { width: MAP_BUTTON, height: MAP_BUTTON, borderRadius: MAP_BUTTON / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  info: { position: 'absolute', left: FLOAT_GAP, width: 26, height: 26, borderRadius: 13, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  // Immer dunkel auf hellem Grund, damit der Maßstab auch auf Satellitenbildern lesbar ist
  scale: { height: SCALE_HEIGHT, alignItems: 'center', gap: 2, paddingHorizontal: 7, paddingTop: 2, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.88)' },
  label: { fontSize: 12, lineHeight: 15, fontWeight: '700', color: '#1B1D1F' },
  bar: { height: 5, borderWidth: 2, borderTopWidth: 0, borderColor: '#1B1D1F' },
});
