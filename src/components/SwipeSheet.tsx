import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Easing, type LayoutChangeEvent, PanResponder, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { HANDLE_HEIGHT, isVertical, SheetHandle } from '@/components/SheetHandle';
import { radius, shadow, useColors } from '@/theme/colors';

/** 0 = nur der feste Teil, 1 = dazu der obere Teil (Werte), 2 = statt der Werte das Menü darunter */
export type SheetStage = 0 | 1 | 2;

const PAD = 10;
/** So weit muss der Finger mindestens für eine Stufe, auch wenn das Fenster dabei kaum höher wird */
const MIN_STEP = 80;

/** Stufe (auch dazwischen), zu der der Finger von `from` aus gezogen hat. Nach oben ist `dy` negativ. */
export function dragTo(heights: readonly number[], from: number, dy: number, min: number) {
  let at = from;
  let left = -dy;
  while (left !== 0) {
    const dir = left > 0 ? 1 : -1;
    const next = at + dir;
    if (next > 2 || next < min) return at;
    const step = Math.max(MIN_STEP, Math.abs(heights[next] - heights[at]));
    if (Math.abs(left) < step) return at + left / step;
    left -= dir * step;
    at = next;
  }
  return at;
}

/**
 * Schwebendes Fenster, das man am Strich oder an jeder anderen Stelle nach oben und unten wischt.
 * Es folgt dem Finger und rastet in der nächsten Stufe ein. Mit offenem Menü ist der obere Teil zu,
 * damit mehr Karte zu sehen bleibt. Ohne oberen Teil (`upper`) gibt es nur zu (1) und offen (2).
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
  // Ausgeklappte Höhe je Stufe
  const heights = [0, top, menuH];
  const [at] = useState(() => new Animated.Value(stage));
  const measured = (!upper || upperH > 0) && menuH > 0;
  const shown = useRef(false);

  function settle(to: number) {
    Animated.timing(at, { toValue: to, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }

  useEffect(() => {
    if (!measured) return;
    // beim ersten Anzeigen ohne Bewegung
    if (shown.current) settle(stage);
    else at.setValue(stage);
    shown.current = true;
  }, [stage, measured]); // eslint-disable-line react-hooks/exhaustive-deps

  const height = HANDLE_HEIGHT + fixedH + PAD + heights[stage];
  // Sofort melden, sobald der feste Teil steht: Darüber stehen die Kartenknöpfe, sie dürfen nie verdeckt sein
  useEffect(() => {
    if (fixedH) onHeight?.(height);
  }, [height, fixedH]); // eslint-disable-line react-hooks/exhaustive-deps

  // Die Wischgeste wird nur einmal angelegt und liest hier die aktuellen Werte
  const now = useRef({ heights, stage, onStage, min: upper ? 0 : 1 });
  now.current = { heights, stage, onStage, min: upper ? 0 : 1 };
  const [pan] = useState(() =>
    PanResponder.create({
      // erst ab einer deutlichen Bewegung nach oben oder unten, damit Knöpfe und seitliches Blättern weiter gehen
      onMoveShouldSetPanResponder: (_, g) => isVertical(g),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        const { heights: h, stage: from, min } = now.current;
        at.setValue(dragTo(h, from, g.dy, min));
      },
      onPanResponderRelease: (_, g) => {
        const { heights: h, stage: from, min, onStage: change } = now.current;
        // mit Schwung etwas weiter, als der Finger gekommen ist
        let to = Math.round(dragTo(h, from, g.dy + g.vy * 160, min));
        // ein kurzer, schneller Wisch genügt für eine Stufe
        if (to === from && Math.abs(g.vy) > 0.3) to = Math.min(2, Math.max(min, from + (g.vy < 0 ? 1 : -1)));
        if (to === from) settle(from);
        else change(to as SheetStage);
      },
      onPanResponderTerminate: () => settle(now.current.stage),
    }),
  );

  const measure = (set: (h: number) => void) => (e: LayoutChangeEvent) => set(Math.round(e.nativeEvent.layout.height));
  const part = (outputRange: number[]) => at.interpolate({ inputRange: [0, 1, 2], outputRange, extrapolate: 'clamp' });

  return (
    <View {...pan.panHandlers} style={[styles.sheet, { backgroundColor: c.surface }, shadow, style]}>
      <SheetHandle label={stage === 2 ? 'Menü zuklappen' : stage === 1 ? 'Menü aufklappen' : 'Werte aufklappen'} onPress={() => onStage(stage === 2 ? 1 : ((stage + 1) as SheetStage))} />
      {!!upper && (
        <Animated.View style={{ height: part([0, upperH, 0]), overflow: 'hidden' }} aria-hidden={stage !== 1}>
          <View onLayout={measure(setUpperH)} style={[styles.content, { paddingBottom: 6 }]}>{upper}</View>
        </Animated.View>
      )}
      <View onLayout={measure(setFixedH)}>{children}</View>
      <Animated.View style={{ height: part([0, 0, menuH]), overflow: 'hidden' }} aria-hidden={stage < 2}>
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
});
