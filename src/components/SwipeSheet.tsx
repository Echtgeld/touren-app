import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Easing, type LayoutChangeEvent, PanResponder, Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { radius, shadow, useColors } from '@/theme/colors';

/** 0 = nur der feste Teil, 1 = dazu der obere Teil (Werte), 2 = dazu das Menü darunter */
export type SheetStage = 0 | 1 | 2;

const PAD = 10;
const HANDLE_HEIGHT = 17;

/**
 * Schwebendes Fenster, das man wie bei Komoot am Griff oder an jeder anderen Stelle nach oben
 * und unten wischt. Es folgt dem Finger und rastet in der nächsten Stufe ein.
 * Ohne oberen Teil (`upper`) gibt es nur zu (1) und offen (2).
 */
export function SwipeSheet({ upper, children, menu, stage, onStage, onHeight, style }: {
  upper?: ReactNode;
  children: ReactNode;
  menu: ReactNode;
  stage: SheetStage;
  onStage: (s: SheetStage) => void;
  /** Höhe des Fensters in der gewählten Stufe */
  onHeight?: (h: number) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const [upperH, setUpperH] = useState(0);
  const [fixedH, setFixedH] = useState(0);
  const [menuH, setMenuH] = useState(0);
  const top = upper ? upperH : 0;
  // Ausgeklappte Höhe (oberer Teil + Menü) je Stufe
  const snaps = [0, top, top + menuH];
  const [open] = useState(() => new Animated.Value(0));
  const measured = (!upper || upperH > 0) && menuH > 0;
  const shown = useRef(false);

  function settle(to: number) {
    Animated.timing(open, { toValue: to, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }

  const target = snaps[stage];
  useEffect(() => {
    if (!measured) return;
    // beim ersten Anzeigen ohne Bewegung
    if (shown.current) settle(target);
    else open.setValue(target);
    shown.current = true;
  }, [target, measured]); // eslint-disable-line react-hooks/exhaustive-deps

  const height = HANDLE_HEIGHT + fixedH + PAD + target;
  // Sofort melden, sobald der feste Teil steht: Darüber stehen die Kartenknöpfe, sie dürfen nie verdeckt sein
  useEffect(() => {
    if (fixedH) onHeight?.(height);
  }, [height, fixedH]); // eslint-disable-line react-hooks/exhaustive-deps

  // Die Wischgeste wird nur einmal angelegt und liest hier die aktuellen Werte
  const now = useRef({ snaps, stage, onStage, min: upper ? 0 : 1 });
  now.current = { snaps, stage, onStage, min: upper ? 0 : 1 };
  const [pan] = useState(() =>
    PanResponder.create({
      // erst ab einer deutlichen Bewegung nach oben oder unten, damit Knöpfe und seitliches Blättern weiter gehen
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 8 && Math.abs(g.dy) > 1.5 * Math.abs(g.dx),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        const { snaps: s, stage: from } = now.current;
        open.setValue(Math.min(s[2], Math.max(0, s[from] - g.dy)));
      },
      onPanResponderRelease: (_, g) => {
        const { snaps: s, stage: from, min, onStage: change } = now.current;
        // mit Schwung etwas weiter, als der Finger gekommen ist
        const at = s[from] - g.dy - g.vy * 160;
        let to = from as number;
        for (let k = min; k <= 2; k++) if (Math.abs(s[k] - at) < Math.abs(s[to] - at)) to = k;
        // ein kurzer, schneller Wisch genügt für eine Stufe
        if (to === from && Math.abs(g.vy) > 0.3) to = Math.min(2, Math.max(min, from + (g.vy < 0 ? 1 : -1)));
        if (to === from) settle(s[from]);
        else change(to as SheetStage);
      },
      onPanResponderTerminate: () => settle(now.current.snaps[now.current.stage]),
    }),
  );

  const measure = (set: (h: number) => void) => (e: LayoutChangeEvent) => set(Math.round(e.nativeEvent.layout.height));
  const part = (from: number, h: number) => open.interpolate({ inputRange: [from, from + Math.max(1, h)], outputRange: [0, h], extrapolate: 'clamp' });

  return (
    <View {...pan.panHandlers} style={[styles.sheet, { backgroundColor: c.surface }, shadow, style]}>
      <Pressable
        hitSlop={12}
        onPress={() => onStage(stage === 2 ? 1 : ((stage + 1) as SheetStage))}
        accessibilityRole="button"
        accessibilityLabel={stage === 2 ? 'Menü zuklappen' : stage === 1 ? 'Menü aufklappen' : 'Werte aufklappen'}
        style={styles.handleArea}
      >
        <View style={[styles.handle, { backgroundColor: c.muted }]} />
      </Pressable>
      {!!upper && (
        <Animated.View style={{ height: part(0, upperH), overflow: 'hidden' }} aria-hidden={stage === 0}>
          <View onLayout={measure(setUpperH)} style={[styles.content, { paddingBottom: 6 }]}>{upper}</View>
        </Animated.View>
      )}
      <View onLayout={measure(setFixedH)}>{children}</View>
      <Animated.View style={{ height: part(top, menuH), overflow: 'hidden' }} aria-hidden={stage < 2}>
        <View onLayout={measure(setMenuH)} style={styles.content}>{menu}</View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', borderRadius: radius.l, paddingHorizontal: PAD, paddingBottom: PAD },
  // Absolut, damit der Inhalt auch im zugeklappten Teil (Höhe 0) seine volle Höhe misst. Im normalen
  // Fluss misst iOS dort 0 (der Browser nicht), dann ließe sich das Fenster nie aufklappen.
  content: { position: 'absolute', top: 0, left: 0, right: 0 },
  handleArea: { height: HANDLE_HEIGHT, alignItems: 'center', paddingTop: 6 },
  handle: { width: 40, height: 5, borderRadius: 3 },
});
