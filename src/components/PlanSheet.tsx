import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Easing, type LayoutChangeEvent, PanResponder, ScrollView, StyleSheet, View } from 'react-native';

import { HANDLE_HEIGHT, isVertical, SheetHandle } from '@/components/SheetHandle';
import { dragTo } from '@/components/SwipeSheet';
import { IS_WEB, SCROLLBAR } from '@/lib/platform';
import { FLOAT_GAP, floatPanel, shadow, useColors } from '@/theme/colors';

const PAD = 10;
/** So weit (Punkte) über den Anfang hinaus nach unten gezogen, klappt das Fenster zu */
const PULL = 36;

/**
 * Fenster der fertigen Planung: oben die Tourdaten, unten fest die Knöpfe. Zugeklappt sind nur die wichtigsten Werte
 * zu sehen, aufgeklappt rollen alle Bereiche über den Knöpfen, die dabei an ihrer Stelle bleiben.
 */
export function PlanSheet({ values, sections, children, open, onOpen, still, maxHeight, onHeight }: {
  /** immer zu sehen */
  values: ReactNode;
  /** nur aufgeklappt, unter den Werten */
  sections: ReactNode;
  /** feste Knöpfe */
  children: ReactNode;
  open: boolean;
  onOpen: (open: boolean) => void;
  /** Inhalt rollt gerade nicht, z. B. beim Ziehen im Höhenprofil */
  still?: boolean;
  /** größte Höhe des ganzen Fensters */
  maxHeight: number;
  onHeight: (h: number) => void;
}) {
  const c = useColors();
  const [valuesH, setValuesH] = useState(0);
  const [moreH, setMoreH] = useState(0);
  const [fixedH, setFixedH] = useState(0);
  const frame = HANDLE_HEIGHT + fixedH + 2 * PAD;
  const full = Math.max(valuesH, Math.min(valuesH + moreH, maxHeight - frame));
  const [at] = useState(() => new Animated.Value(open ? 2 : 1));
  const list = useRef<ScrollView>(null);
  const ready = valuesH > 0 && fixedH > 0;

  const settle = (to: number) => Animated.timing(at, { toValue: to, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  useEffect(() => {
    settle(open ? 2 : 1);
    if (!open) list.current?.scrollTo({ y: 0, animated: false });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const height = frame + (open ? full : valuesH);
  useEffect(() => {
    if (ready) onHeight(height);
  }, [height, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // Die Geste wird nur einmal angelegt und liest hier die aktuellen Werte
  const now = useRef({ open, onOpen, valuesH, full });
  now.current = { open, onOpen, valuesH, full };
  const inList = useRef(false);
  const [pan] = useState(() =>
    PanResponder.create({
      // Aufgeklappt gehört der Finger in den Tourdaten dem Rollen
      onMoveShouldSetPanResponder: (_, g) => isVertical(g) && !(now.current.open && inList.current),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        const { open: o, valuesH: v, full: f } = now.current;
        at.setValue(dragTo([0, v, f], o ? 2 : 1, g.dy, 1));
      },
      onPanResponderRelease: (_, g) => {
        const { open: o, valuesH: v, full: f, onOpen: change } = now.current;
        const from = o ? 2 : 1;
        let to = Math.round(dragTo([0, v, f], from, g.dy + g.vy * 160, 1));
        if (to === from && Math.abs(g.vy) > 0.3) to = g.vy < 0 ? 2 : 1;
        if (to === from) settle(from);
        else change(to === 2);
      },
      onPanResponderTerminate: () => settle(now.current.open ? 2 : 1),
    }),
  );
  const measure = (set: (h: number) => void) => (e: LayoutChangeEvent) => set(Math.round(e.nativeEvent.layout.height));
  const part = (a: number, b: number) => at.interpolate({ inputRange: [1, 2], outputRange: [a, b], extrapolate: 'clamp' });

  return (
    <View {...pan.panHandlers} style={[styles.sheet, { backgroundColor: c.surface }, shadow]}>
      <SheetHandle label={open ? 'Tourdaten zuklappen' : 'Tourdaten aufklappen'} onPress={() => onOpen(!open)} />
      <Animated.View style={{ height: part(valuesH, full) }} onTouchStart={() => { inList.current = true; }} onTouchEnd={() => { inList.current = false; }} onTouchCancel={() => { inList.current = false; }}>
        <ScrollView
          ref={list}
          scrollEnabled={open && !still}
          showsVerticalScrollIndicator={open}
          onScrollEndDrag={(e) => { if (e.nativeEvent.contentOffset.y < -PULL) onOpen(false); }}
          style={styles.scroll}
          contentContainerStyle={{ paddingLeft: PAD, paddingRight: PAD - SCROLLBAR }}
        >
          <View onLayout={measure(setValuesH)}>{values}</View>
          <View onLayout={measure(setMoreH)} aria-hidden={!open}>{sections}</View>
        </ScrollView>
      </Animated.View>
      <View onLayout={measure(setFixedH)} style={[styles.fixed, open && { borderTopColor: c.line }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { ...floatPanel, left: FLOAT_GAP, right: FLOAT_GAP, paddingHorizontal: PAD, paddingBottom: PAD, overflow: 'hidden' },
  // Bis zum Fensterrand, damit der Scrollbalken neben dem Inhalt steht
  scroll: { flex: 1, marginHorizontal: -PAD, ...(IS_WEB && ({ scrollbarGutter: 'stable' } as object)) },
  fixed: { gap: 10, paddingTop: PAD, marginHorizontal: -PAD, paddingHorizontal: PAD, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'transparent' },
});
