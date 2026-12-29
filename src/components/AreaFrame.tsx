import { useMemo, useRef } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';

/** Rahmen in Punkten der Karte */
export type Frame = { l: number; t: number; r: number; b: number };

const DIM = 'rgba(20,19,16,0.42)';
/** Tippfläche der Ecken */
const TOUCH = 52;
/** Arm und Stärke der Winkel */
const ARM = 26;
const THICK = 6;
const MIN = 90;

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), Math.max(a, b));

/**
 * Ziehbarer Rahmen über einer Karte. Außerhalb ist die Karte abgedunkelt. Nur die Ecken fangen den Finger,
 * dazwischen lässt sich die Karte darunter schieben und zoomen.
 */
export function AreaFrame({ frame, limits, fixed, onChange }: { frame: Frame; /** so weit darf der Rahmen gehen */ limits: Frame; /** ohne Griffe zum Ziehen */ fixed?: boolean; onChange: (f: Frame) => void }) {
  const { l, t, r, b } = frame;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={[styles.dim, { left: 0, right: 0, top: 0, height: t }]} />
        <View style={[styles.dim, { left: 0, right: 0, top: b, bottom: 0 }]} />
        <View style={[styles.dim, { left: 0, width: l, top: t, height: b - t }]} />
        <View style={[styles.dim, { left: r, right: 0, top: t, height: b - t }]} />
        <View style={[styles.line, { left: l - 2, top: t - 2, width: r - l + 4, height: b - t + 4 }]} />
      </View>
      {(['l', 'r'] as const).map((x) => (['t', 'b'] as const).map((y) => (
        <Corner key={x + y} x={x} y={y} frame={frame} limits={limits} fixed={fixed} onChange={onChange} />
      )))}
    </View>
  );
}

const NAMES = { lt: 'links oben', rt: 'rechts oben', lb: 'links unten', rb: 'rechts unten' };

function Corner({ x, y, frame, limits, fixed, onChange }: { x: 'l' | 'r'; y: 't' | 'b'; frame: Frame; limits: Frame; fixed?: boolean; onChange: (f: Frame) => void }) {
  // Immer der neueste Stand, der Finger behält denselben PanResponder
  const now = useRef({ frame, limits, onChange });
  now.current = { frame, limits, onChange };
  const start = useRef(frame);
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { start.current = now.current.frame; },
    onPanResponderMove: (_, g) => {
      const { limits: m, onChange: change } = now.current;
      const f = { ...start.current };
      if (x === 'l') f.l = clamp(f.l + g.dx, m.l, f.r - MIN);
      else f.r = clamp(f.r + g.dx, f.l + MIN, m.r);
      if (y === 't') f.t = clamp(f.t + g.dy, m.t, f.b - MIN);
      else f.b = clamp(f.b + g.dy, f.t + MIN, m.b);
      change(f);
    },
  }), [x, y]);
  const left = x === 'l';
  const top = y === 't';
  return (
    <View
      {...(fixed ? {} : pan.panHandlers)}
      pointerEvents={fixed ? 'none' : 'auto'}
      accessibilityLabel={`Ecke ${NAMES[`${x}${y}`]} ziehen`}
      style={[styles.corner, { left: frame[x] - TOUCH / 2, top: frame[y] - TOUCH / 2 }]}
    >
      <View
        style={[
          styles.angle,
          left ? { left: TOUCH / 2 - THICK, borderLeftWidth: THICK } : { right: TOUCH / 2 - THICK, borderRightWidth: THICK },
          top ? { top: TOUCH / 2 - THICK, borderTopWidth: THICK } : { bottom: TOUCH / 2 - THICK, borderBottomWidth: THICK },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  dim: { position: 'absolute', backgroundColor: DIM },
  line: { position: 'absolute', borderWidth: 2, borderColor: '#FFFFFF' },
  corner: { position: 'absolute', width: TOUCH, height: TOUCH },
  angle: { position: 'absolute', width: ARM, height: ARM, borderColor: '#FFFFFF' },
});
