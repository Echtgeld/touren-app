import { useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';

import type { Span } from '@/lib/tourFilter';
import { shadow, useColors } from '@/theme/colors';

const THUMB = 26;

/** Stelle eines Werts zwischen den Stufen, 0 bis 1 */
function positionOf(v: number, stops: readonly number[]) {
  const n = stops.length - 1;
  if (v <= stops[0]) return 0;
  if (v >= stops[n]) return 1;
  const i = stops.findIndex((s) => s > v) - 1;
  return (i + (v - stops[i]) / (stops[i + 1] - stops[i])) / n;
}

/**
 * Schieberegler mit festen Stufen. Mit zwei Griffen für „von – bis“, die letzte Stufe heißt „ohne Grenze“ (null).
 * `single`: nur ein Griff, geändert wird dann `max`.
 */
export function RangeSlider({ stops, value, onChange, single, exact, label }: {
  stops: readonly number[]; value: Span; onChange: (v: Span) => void; single?: boolean; /** beide Griffe dürfen auf derselben Stufe stehen (z. B. genau 2 Gipfel) */ exact?: boolean; label: string;
}) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const lo = single ? 0 : positionOf(value.min, stops);
  const hi = value.max == null ? 1 : positionOf(value.max, stops);
  // Der Griff liest immer die aktuellen Werte, ohne dass die Geste neu angelegt wird
  const now = useRef({ width, value, onChange, lo, hi, stops });
  now.current = { width, value, onChange, lo, hi, stops };
  const thumb = useRef<'min' | 'max'>('max');
  const from = useRef(0);
  // Beide Griffe auf derselben Stelle: Erst die Richtung entscheidet, welcher gemeint ist
  const open = useRef(false);

  const [pan] = useState(() => {
    const move = (x: number) => {
      const n = now.current;
      const { stops } = n;
      const last = stops.length - 1;
      if (!n.width) return;
      const i = Math.round(Math.max(0, Math.min(1, x / n.width)) * last);
      if (single) return n.onChange({ min: n.value.min, max: stops[i] });
      if (exact) {
        const top = n.value.max ?? stops[last];
        if (thumb.current === 'max') n.onChange({ min: Math.min(n.value.min, stops[i]), max: i === last ? null : stops[i] });
        else n.onChange({ min: stops[i], max: i === last ? null : n.value.max == null ? null : Math.max(top, stops[i]) });
        return;
      }
      if (thumb.current === 'max') {
        const max = i === last ? null : stops[Math.max(i, 1)];
        n.onChange({ min: max != null && n.value.min >= max ? stops[Math.max(0, i - 1)] : n.value.min, max });
      } else {
        const min = stops[Math.min(i, last - 1)];
        n.onChange({ min, max: n.value.max != null && n.value.max <= min ? stops[Math.min(i + 1, last)] : n.value.max });
      }
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const n = now.current;
        // Die Griffe ragen über den Balken hinaus, deshalb liegt er um einen halben Griff eingerückt
        const x = e.nativeEvent.locationX - THUMB / 2;
        from.current = x;
        const [a, b] = [n.lo * n.width, n.hi * n.width];
        thumb.current = single || Math.abs(x - b) < Math.abs(x - a) || (a === b && x >= a) ? 'max' : 'min';
        open.current = !!exact && a === b && Math.abs(x - a) < THUMB;
        if (!open.current) move(x);
      },
      onPanResponderMove: (_, g) => {
        if (open.current) {
          if (Math.abs(g.dx) < 4) return;
          thumb.current = g.dx > 0 ? 'max' : 'min';
          open.current = false;
        }
        move(from.current + g.dx);
      },
    });
  });

  const knob = (at: number) => <View style={[styles.thumb, shadow, { left: at * width, borderColor: c.accent, backgroundColor: c.surface }]} />;
  return (
    <View style={styles.box} accessible accessibilityRole="adjustable" accessibilityLabel={label} {...pan.panHandlers}>
      {/* Berührungen bekommt nur der äußere Kasten, sonst zählt die Stelle ab dem Griff */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={[styles.track, { backgroundColor: c.surface2 }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          <View style={[styles.fill, { backgroundColor: c.accent, left: lo * width, width: Math.max(0, (hi - lo) * width) }]} />
        </View>
        {width > 0 && !single && knob(lo)}
        {width > 0 && knob(hi)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { height: 44 },
  track: { position: 'absolute', left: THUMB / 2, right: THUMB / 2, top: 19, height: 6, borderRadius: 3 },
  fill: { position: 'absolute', height: 6, borderRadius: 3 },
  thumb: { position: 'absolute', top: 9, width: THUMB, height: THUMB, borderRadius: THUMB / 2, borderWidth: 3 },
});
