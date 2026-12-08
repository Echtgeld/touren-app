import { useMemo, useRef } from 'react';
import { type GestureResponderEvent, View } from 'react-native';

import { useColors } from '@/theme/colors';

/**
 * Seitliches Wischen irgendwo auf der Seite wechselt die Sportart (Alle → Sportart 1 → Sportart 2 …).
 * Nutzt die rohen Touch-Ereignisse, die auch ankommen, wenn ein Knopf, eine Liste oder
 * die scrollende Seite den Finger übernimmt. Nur deutlich waagerechte Bewegungen zählen.
 */
export function useSportSwipe(ids: string[], value: string, onChange: (id: string) => void) {
  const state = useRef({ ids, value, onChange });
  state.current = { ids, value, onChange };
  const touch = useRef<{ x: number; y: number; lx: number; ly: number; t: number; multi: boolean } | null>(null);
  return useMemo(() => {
    const finish = () => {
      const s = touch.current;
      touch.current = null;
      if (!s || s.multi) return;
      const dx = s.lx - s.x;
      const dy = s.ly - s.y;
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5 || Date.now() - s.t > 1000) return;
      const { ids: list, value: v, onChange: set } = state.current;
      if (list.length < 2) return;
      const i = Math.max(0, list.indexOf(v));
      const next = dx < 0 ? Math.min(list.length - 1, i + 1) : Math.max(0, i - 1);
      if (next !== i) set(list[next]);
    };
    return {
      onTouchStart: (e: GestureResponderEvent) => {
        const { pageX, pageY } = e.nativeEvent;
        if (e.nativeEvent.touches.length > 1) {
          if (touch.current) touch.current.multi = true;
          return;
        }
        touch.current = { x: pageX, y: pageY, lx: pageX, ly: pageY, t: Date.now(), multi: false };
      },
      onTouchMove: (e: GestureResponderEvent) => {
        const s = touch.current;
        if (!s) return;
        if (e.nativeEvent.touches.length > 1) s.multi = true;
        s.lx = e.nativeEvent.pageX;
        s.ly = e.nativeEvent.pageY;
      },
      onTouchEnd: finish,
      onTouchCancel: finish,
    };
  }, []);
}

/** Punkte, die zeigen, welche Sportart gerade gewählt ist */
export function SportDots({ ids, value, colors }: { ids: string[]; value: string; colors?: Record<string, string> }) {
  const c = useColors();
  if (ids.length < 2) return null;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
      {ids.map((id) => (
        <View
          key={id}
          style={{
            width: id === value ? 16 : 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: id === value ? (colors?.[id] ?? c.accent) : c.line,
          }}
        />
      ))}
    </View>
  );
}
