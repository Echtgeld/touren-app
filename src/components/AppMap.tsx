import { type CameraRef, Map, type MapProps, type MapRef } from '@maplibre/maplibre-react-native';
import { Info, Minus, Plus } from 'lucide-react-native';
import { Children, type ReactNode, type Ref, type RefObject, useImperativeHandle, useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { G, Path, Rect, Text as SvgText } from 'react-native-svg';

import { MapRoundButton } from '@/components/MapTypeButton';
import { IS_WEB, usePcLayout } from '@/lib/platform';
import { FLOAT_GAP, MAP_BUTTON, MAP_BUTTON_SLOP, MAP_ICON, mapButtonBox, useColors, useDark } from '@/theme/colors';

type Props = Omit<MapProps, 'ref' | 'logo' | 'compass' | 'compassPosition' | 'compassHiddenFacingNorth' | 'scaleBar' | 'scaleBarPosition' | 'attribution' | 'attributionPosition' | 'onRegionIsChanging'> & {
  ref?: Ref<MapRef>;
  cameraRef: RefObject<CameraRef | null>;
  /**
   * Runde Knöpfe von oben nach unten, sie stehen unten rechts zwischen Kompass und Maßstab.
   * Auf jeder Karte gleich, von unten: Kartentyp, Mein Standort, Ganze Tour, Gipfel, Kompass, darüber `extras`.
   */
  controls?: ReactNode;
  /** Zusätze nur dieser Karte, sie stehen über dem Kompass */
  extras?: ReactNode;
  /** Abstand der Knöpfe zum unteren Rand, z. B. über einem schwebenden Fenster */
  controlsBottom?: number;
  /** Platz, der oben frei bleibt. Reicht die Höhe nicht für alle Knöpfe, stehen sie in zwei Spalten */
  controlsTop?: number;
  /** Ohne Knöpfe und Maßstab, solange ein Fenster fast die ganze Karte verdeckt */
  bare?: boolean;
  /** Liegt über der Karte, aber unter den Knöpfen, z. B. ein Rahmen zum Ziehen */
  overlay?: ReactNode;
  /** Während und nach jeder Bewegung der Karte, z. B. um beim Zoomen neu zusammenzufassen */
  onMove?: (view: { zoom: number; bounds: [number, number, number, number] }) => void;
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

/** So weit auseinander, dass sich die Tippflächen der Knöpfe nicht überdecken */
const GAP = 2 * MAP_BUTTON_SLOP;
const SCALE_HEIGHT = 29;
const INFO = 24;
/** Mitte des i unter der Mitte des Zurück-Knopfs */
const INFO_LEFT = FLOAT_GAP + (MAP_BUTTON - INFO) / 2;

/**
 * Karte mit Knöpfen, Kompass und Maßstab, auf jeder Seite gleich angeordnet: alles unten rechts,
 * die Quellenangabe (i) unten links. Kompass und i sind eigene Knöpfe, weil MapLibre seine eigenen
 * am sicheren Bereich des iPhones ausrichtet und sie sonst verschoben zu den anderen stehen.
 */
export function AppMap({ ref, cameraRef, controls, extras, controlsBottom = FLOAT_GAP, controlsTop = GAP, bare, overlay, onNorth, onMove, onRegionDidChange, ...props }: Props) {
  const c = useColors();
  const pc = usePcLayout();
  const map = useRef<MapRef>(null);
  useImperativeHandle(ref, () => map.current!);
  const [view] = useState(createView);
  const [height, setHeight] = useState(0);

  const north = () => cameraRef.current?.setStop({ bearing: 0, duration: 300, easing: 'ease' });
  const zoomBy = (d: number) => cameraRef.current?.zoomTo((view.get()?.zoom ?? 10) + d, { duration: 250 });
  const items: ReactNode[] = [
    ...Children.toArray(extras),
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
        attribution={IS_WEB && !bare}
        attributionPosition={{ bottom: controlsBottom, left: INFO_LEFT, right: FLOAT_GAP + SCALE_WIDTH + 2 * EDGE + GAP }}
        onRegionIsChanging={(e) => {
          view.set(e.nativeEvent);
          onMove?.(e.nativeEvent as never);
        }}
        onRegionDidChange={(e) => {
          view.set(e.nativeEvent);
          onMove?.(e.nativeEvent as never);
          onRegionDidChange?.(e);
        }}
      />
      {overlay}
      {!IS_WEB && !bare && (
        <Pressable
          accessibilityLabel="Quellen der Karte"
          hitSlop={8}
          onPress={() => map.current?.showAttribution()}
          style={[styles.info, { bottom: controlsBottom, backgroundColor: c.mapButton, borderColor: c.mapButtonBorder }]}
        >
          <Info size={14} color={c.text} strokeWidth={1.8} />
        </Pressable>
      )}
      {!bare && <View pointerEvents="box-none" style={[styles.corner, { bottom: controlsBottom }]}>
        <View pointerEvents="box-none" style={styles.columns}>
          {columns.map((col, i) => (
            <View key={i} pointerEvents="box-none" style={{ gap: GAP }}>{col}</View>
          ))}
        </View>
        <MapScale view={view} />
      </View>}
    </View>
  );
}

/** Zeigt nach Norden, Antippen dreht die Karte wieder nach Norden */
function Compass({ view, onPress }: { view: ViewStore; onPress: () => void }) {
  const c = useColors();
  const bearing = useSyncExternalStore(view.subscribe, () => Math.round(view.get()?.bearing ?? 0));
  return (
    <Pressable accessibilityLabel="Karte nach Norden drehen" hitSlop={MAP_BUTTON_SLOP} onPress={onPress} style={[mapButtonBox, { backgroundColor: c.mapButton, borderColor: c.mapButtonBorder }]}>
      <View style={{ transform: [{ rotate: `${-bearing}deg` }] }}>
        <Svg width={MAP_ICON + 4} height={MAP_ICON + 4} viewBox="0 0 26 26">
          <Path d="M13 2 L17.5 13 H8.5 Z" fill="#E03131" />
          <Path d="M13 24 L17.5 13 H8.5 Z" fill={c.muted} />
        </Svg>
      </View>
    </Pressable>
  );
}

const SCALE_WIDTH = 92;
/** Platz links und rechts neben dem Balken: für die halbe erste und letzte Zahl samt Umriss */
const EDGE = 11;

/** Größte runde Strecke, die in den Maßstab passt. Die Hälfte davon ist auch rund und steht in der Mitte. */
function scaleFor({ center, zoom }: MapView) {
  const perPoint = (40_075_016.686 * Math.cos((center[1] * Math.PI) / 180)) / (512 * 2 ** zoom);
  const max = perPoint * SCALE_WIDTH;
  const base = 10 ** Math.floor(Math.log10(max));
  const m = [8, 6, 5, 4, 3, 2, 1.5, 1].map((f) => f * base).find((v) => v <= max) ?? base;
  const km = m >= 1000;
  const text = (v: number) => (km ? v / 1000 : v).toLocaleString('de-DE', { maximumFractionDigits: 2 });
  return [text(m / 2), text(m), km ? 'km' : 'm', Math.round(m / perPoint)].join('|');
}

/**
 * Maßstab wie bei Komoot: ohne Kästchen, Schrift mit Umriss, Balken in zwei Hälften.
 * Die Zahlen stehen genau mittig über Anfang, Mitte und Ende, die Einheit unter dem Balken an seinem rechten Ende.
 */
function MapScale({ view }: { view: ViewStore }) {
  const c = useColors();
  const dark = useDark();
  const scale = useSyncExternalStore(view.subscribe, () => {
    const v = view.get();
    return v ? scaleFor(v) : '';
  });
  if (!scale) return <View style={{ height: SCALE_HEIGHT }} />;
  const [half, full, unit, w] = scale.split('|');
  const width = Number(w);
  const outline = dark ? 'rgba(0,0,0,0.8)' : 'rgba(255,255,255,0.9)';
  const label = (text: string, x: number, y: number, anchor: 'middle' | 'end') => {
    const at = { x, y, textAnchor: anchor, fontSize: 10.5, fontWeight: '600', fontFamily: IS_WEB ? 'system-ui, sans-serif' : undefined } as const;
    // Umriss zuerst, damit er die Schrift nicht dünner macht
    return (
      <G key={`${text}${y}${anchor}`}>
        <SvgText {...at} fill={outline} stroke={outline} strokeWidth={2} strokeLinejoin="round">{text}</SvgText>
        <SvgText {...at} fill={c.text}>{text}</SvgText>
      </G>
    );
  };
  return (
    <View pointerEvents="none" style={{ marginRight: -5 }}>
      <Svg width={width + 2 * EDGE} height={SCALE_HEIGHT}>
        {label('0', EDGE, 10, 'middle')}
        {label(half, EDGE + width / 2, 10, 'middle')}
        {label(full, EDGE + width, 10, 'middle')}
        <Rect x={EDGE} y={14} width={width} height={3} rx={1.5} fill={outline} stroke={outline} strokeWidth={1.2} />
        <Path d={`M${EDGE + width / 2} 14 H${EDGE + 1.5} a1.5 1.5 0 0 0 0 3 H${EDGE + width / 2} Z`} fill={c.text} />
        {label(unit, EDGE + width, 27, 'end')}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  corner: { position: 'absolute', right: FLOAT_GAP, alignItems: 'flex-end', gap: 8 },
  columns: { flexDirection: 'row', alignItems: 'flex-end', gap: GAP },
  info: { position: 'absolute', left: INFO_LEFT, width: INFO, height: INFO, borderRadius: INFO / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
