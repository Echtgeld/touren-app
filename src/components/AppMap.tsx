import { Map, type MapProps, type MapRef } from '@maplibre/maplibre-react-native';
import { type Ref, useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { IS_WEB, usePcLayout } from '@/lib/platform';

type Props = Omit<MapProps, 'ref' | 'logo' | 'compass' | 'compassPosition' | 'compassHiddenFacingNorth' | 'scaleBar' | 'scaleBarPosition' | 'onRegionIsChanging'> & {
  ref?: Ref<MapRef>;
  /** Oberkante des Kompasses, darunter steht der Maßstab */
  controlsTop: number;
  /** Abstand des Kompasses zum rechten Rand (die runden Knöpfe sind 7 breiter) */
  controlsRight?: number;
};

type MapView = { center: number[]; zoom: number };

/** Karte mit Kompass und eigenem Maßstab, auf dem iPhone und am PC gleich */
export function AppMap({ ref, controlsTop, controlsRight = 15, onRegionDidChange, ...props }: Props) {
  const pc = usePcLayout();
  // Nur der Maßstab zeichnet sich beim Bewegen neu, nicht die ganze Karte
  const update = useRef<(v: MapView) => void>(null);
  // In der PC-Ansicht stehen über dem Kompass noch die Knöpfe Plus und Minus
  const scaleTop = controlsTop + (pc ? 97 : IS_WEB ? 40 : 52);
  return (
    <>
      <Map
        {...props}
        ref={ref}
        logo={false}
        compass
        compassHiddenFacingNorth={false}
        compassPosition={{ top: controlsTop, right: controlsRight }}
        onRegionIsChanging={(e) => update.current?.(e.nativeEvent)}
        onRegionDidChange={(e) => {
          update.current?.(e.nativeEvent);
          onRegionDidChange?.(e);
        }}
      />
      <MapScale update={update} style={{ top: scaleTop, right: controlsRight - 3 }} />
    </>
  );
}

const MAX_WIDTH = 72;

/** Größte runde Strecke (1, 2 oder 5 × 10ⁿ), die in den Maßstab passt */
function scaleFor({ center, zoom }: MapView) {
  const perPoint = (40_075_016.686 * Math.cos((center[1] * Math.PI) / 180)) / (512 * 2 ** zoom);
  const max = perPoint * MAX_WIDTH;
  const base = 10 ** Math.floor(Math.log10(max));
  const m = [5, 2, 1].map((f) => f * base).find((v) => v <= max) ?? base;
  return { label: m >= 1000 ? `${(m / 1000).toLocaleString('de-DE')} km` : `${m.toLocaleString('de-DE')} m`, width: Math.round(m / perPoint) };
}

function MapScale({ update, style }: { update: { current: ((v: MapView) => void) | null }; style: object }) {
  const [scale, setScale] = useState<{ label: string; width: number } | null>(null);
  const attach = useCallback(
    (el: View | null) => {
      update.current = el
        ? (v) => {
            const next = scaleFor(v);
            setScale((old) => (old && old.label === next.label && old.width === next.width ? old : next));
          }
        : null;
    },
    [update],
  );
  return (
    <View ref={attach} pointerEvents="none" style={[styles.box, style, !scale && { opacity: 0 }]}>
      <Text style={styles.label} allowFontScaling={false} numberOfLines={1}>{scale?.label ?? ''}</Text>
      <View style={[styles.bar, { width: scale?.width ?? 0 }]} />
    </View>
  );
}

// Immer dunkel auf hellem Grund, damit der Maßstab auch auf Satellitenbildern lesbar ist
const styles = StyleSheet.create({
  box: { position: 'absolute', alignItems: 'center', gap: 2, paddingHorizontal: 7, paddingTop: 3, paddingBottom: 6, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.88)' },
  label: { fontSize: 13, lineHeight: 16, fontWeight: '700', color: '#1B1D1F' },
  bar: { height: 6, borderWidth: 2, borderTopWidth: 0, borderColor: '#1B1D1F' },
});
