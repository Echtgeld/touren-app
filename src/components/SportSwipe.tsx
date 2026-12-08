import { useMemo, useRef } from 'react';
import { PanResponder, View } from 'react-native';

import { useColors } from '@/theme/colors';

/**
 * Seitliches Wischen wechselt die Sportart (Alle → Sportart 1 → Sportart 2 …).
 * Nur deutlich waagerechte Bewegungen zählen, senkrechtes Scrollen bleibt normal.
 */
export function useSportSwipe(ids: string[], value: string, onChange: (id: string) => void) {
  const state = useRef({ ids, value, onChange });
  state.current = { ids, value, onChange };
  return useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_e, g) => Math.abs(g.dx) > 24 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
        onPanResponderTerminationRequest: () => true,
        onPanResponderRelease: (_e, g) => {
          const { ids: list, value: v, onChange: set } = state.current;
          if (Math.abs(g.dx) < 60 || list.length < 2) return;
          const i = Math.max(0, list.indexOf(v));
          const next = g.dx < 0 ? Math.min(list.length - 1, i + 1) : Math.max(0, i - 1);
          if (next !== i) set(list[next]);
        },
      }).panHandlers,
    [],
  );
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
