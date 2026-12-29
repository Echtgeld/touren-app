import { useCallback, useEffect, useRef, useState } from 'react';
import { type GestureResponderEvent, type LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { IS_WEB } from '@/lib/platform';
import { useColors } from '@/theme/colors';

type Props = {
  /** x in Metern, y in der Einheit des Profils; Index = Index im Tourprofil */
  data: { x: number; y: number | null }[];
  unit: string;
  color: string;
  decimals?: number;
  minRange?: number;
  height?: number;
  /** gewählter Index (Cursor) */
  cursor?: number | null;
  /** Cursor per Tippen/Ziehen bewegen */
  onCursor?: (index: number) => void;
  /** Nur Tippen (z. B. um die große Ansicht zu öffnen), liefert den angetippten Index */
  onTap?: (index: number) => void;
  /** Text, der am Cursor angezeigt wird */
  label?: (index: number) => string;
  /** Farbe je Punkt für steile Abschnitte (null = normale Farbe) */
  bands?: (string | null)[];
  /** Fläche unter der Linie, beim Tempo ohne (ruhiger) */
  fill?: boolean;
  /** zweite, graue Kurve im Hintergrund (z. B. Höhe hinter der Geschwindigkeit), eigener Maßstab */
  background?: (number | null)[];
  /** zweite Kurve im selben Maßstab (z. B. Tempo der anderen Fahrt), gleiche Länge wie data */
  second?: { y: (number | null)[]; color: string };
  /** Werte über und unter 0: Die Fläche beginnt an der Nulllinie */
  zero?: boolean;
  /** Gezoomter Ausschnitt [von, bis] in Metern; ohne = ganze Strecke */
  xRange?: [number, number] | null;
  /** Mit zwei Fingern zoomen: liefert den neuen Ausschnitt (null = ganze Strecke) */
  onZoom?: (range: [number, number] | null) => void;
  /** true, solange seitlich gezogen oder gezoomt wird: Die Seite darf dann nicht mitrollen */
  onHold?: (on: boolean) => void;
  /** Finger vom Diagramm genommen (z. B. um den Cursor nach ein paar Sekunden auszublenden) */
  onRelease?: () => void;
};

const PAD = { left: 50, right: 12, top: 12, bottom: 24 };

export function ProfileChart({ data, unit, color, decimals = 0, minRange = 10, height = 150, cursor, onCursor, onTap, label, background, bands, second, zero, xRange, onZoom, onHold, onRelease, fill = true }: Props) {
  const colors = useColors();
  const [w, setW] = useState(0);
  // Zwei-Finger-Zoom: Abstand und Ausschnitt beim Aufsetzen
  const pinch = useRef<{ span: number; center: number; x0: number; x1: number } | null>(null);
  // Wo der Finger aufgesetzt hat, und ob die Seite gerade angehalten ist
  const start = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  const hold = (on: boolean) => {
    if (held.current === on) return;
    held.current = on;
    onHold?.(on);
  };
  // Mausrad: eigener Listener, denn nur so lässt sich das Scrollen der Seite beim Zoomen verhindern
  const wheel = useRef<((e: WheelEvent, left: number) => boolean) | null>(null);
  const wheelRef = useCallback((view: View | null) => {
    if (!IS_WEB || !view) return;
    const el = view as unknown as HTMLElement;
    // Rollt die Seite gerade und das Diagramm gerät dabei unter die Maus, rollt sie weiter
    let scrolled = 0;
    const outside = (e: WheelEvent) => {
      if (!el.contains(e.target as Node)) scrolled = Date.now();
    };
    const over = (e: WheelEvent) => {
      if (Date.now() - scrolled < 300) scrolled = Date.now();
      else if (wheel.current?.(e, el.getBoundingClientRect().left)) e.preventDefault();
    };
    document.addEventListener('wheel', outside, { capture: true, passive: true });
    el.addEventListener('wheel', over, { passive: false });
    return () => {
      document.removeEventListener('wheel', outside, { capture: true });
      el.removeEventListener('wheel', over);
    };
  }, []);
  const H = height;
  const fullMax = data[data.length - 1]?.x || 1;
  const x0 = xRange ? Math.max(0, xRange[0]) : 0;
  const x1 = xRange ? Math.min(fullMax, xRange[1]) : fullMax;
  const all = data
    .map((p, i) => ({ x: p.x, y: p.y, i }))
    .filter((p): p is { x: number; y: number; i: number } => p.y != null && Number.isFinite(p.y));
  // Im Ausschnitt nur die sichtbaren Punkte (plus je einen Nachbarn, damit die Linie bis zum Rand geht)
  const valid = xRange
    ? all.filter((p, k) => (p.x >= x0 && p.x <= x1) || (all[k + 1] && all[k + 1].x >= x0 && p.x < x0) || (all[k - 1] && all[k - 1].x <= x1 && p.x > x1))
    : all;

  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);

  if (valid.length < 2) {
    // gleiche Höhe wie das Diagramm, damit das Fenster darum nicht springt
    return (
      <View onLayout={onLayout} style={{ height: H, justifyContent: 'center' }}>
        <Text style={{ fontSize: 13, color: colors.muted }}>Noch nicht genug Daten</Text>
      </View>
    );
  }

  const spanX = Math.max(1, x1 - x0);
  const inView = valid.filter((p) => p.x >= x0 && p.x <= x1);
  const yList = (inView.length > 1 ? inView : valid).map((p) => p.y);
  if (second) second.y.forEach((y, i) => y != null && data[i].x >= x0 && data[i].x <= x1 && yList.push(y));
  if (zero) yList.push(0);
  let minY = Math.min(...yList);
  let maxY = Math.max(...yList);
  if (maxY - minY < minRange) {
    const mid = (maxY + minY) / 2;
    minY = mid - minRange / 2;
    maxY = mid + minRange / 2;
  }
  if (unit === 'km/h') minY = 0;
  const iw = Math.max(1, w - PAD.left - PAD.right);
  const ih = H - PAD.top - PAD.bottom;
  // Punkte knapp außerhalb des Ausschnitts an den Rand setzen, damit nichts über die Achse ragt
  const sx = (x: number) => PAD.left + Math.min(1, Math.max(0, (x - x0) / spanX)) * iw;
  const sy = (y: number) => PAD.top + (1 - (y - minY) / (maxY - minY)) * ih;

  // Auf höchstens ~300 Punkte ausdünnen
  const step = Math.max(1, Math.floor(valid.length / 300));
  const thin = valid.filter((_, k) => k % step === 0 || k === valid.length - 1);
  const line = thin.map((p, k) => `${k ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
  const base = zero ? sy(0) : PAD.top + ih;
  const area = `${line} L${sx(thin[thin.length - 1].x).toFixed(1)},${base} L${sx(thin[0].x).toFixed(1)},${base} Z`;
  const line2 = second
    ? data
        .map((p, i) => ({ x: p.x, y: second.y[i] }))
        // je ein Nachbar mehr, damit die Linie bis zum Rand geht
        .filter((p, i): p is { x: number; y: number } => p.y != null && (data[i + 1]?.x ?? p.x) >= x0 && (data[i - 1]?.x ?? p.x) <= x1)
        .map((p, k) => `${k ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`)
        .join(' ')
    : '';
  const fmt = (v: number) => v.toLocaleString('de-DE', { maximumFractionDigits: decimals });
  // Mit Nulllinie: 0 statt der Mitte, Ränder nur mit genug Abstand zur 0
  const far = (maxY - minY) * 0.15;
  const ticksY = zero ? [...(minY < -far ? [minY] : []), 0, ...(maxY > far ? [maxY] : [])] : [minY, (minY + maxY) / 2, maxY];
  // Kleinster Ausschnitt: 200 m, bei weit auseinanderliegenden Werten so viel, dass noch eine Kurve zu sehen ist
  const minWidth = Math.min(fullMax, Math.max(200, (12 * fullMax) / data.length));
  // Mit zwei Nachkommastellen ab 10 km passen nur drei Beschriftungen nebeneinander
  const ticksX = xRange && x1 >= 10_000 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1];

  // Index des Punktes, der der angetippten x-Position am nächsten liegt
  function indexAt(px: number) {
    const target = x0 + ((Math.min(Math.max(px, PAD.left), PAD.left + iw) - PAD.left) / iw) * spanX;
    let lo = 0;
    let hi = valid.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (valid[mid].x < target) lo = mid;
      else hi = mid;
    }
    return Math.abs(valid[lo].x - target) <= Math.abs(valid[hi].x - target) ? valid[lo].i : valid[hi].i;
  }

  // Hintergrundkurve auf die Diagrammhöhe skalieren
  let bgPath = '';
  if (background) {
    const bv = background.map((v, i) => ({ v, x: data[i]?.x })).filter((p): p is { v: number; x: number } => p.v != null && p.x != null && p.x >= x0 && p.x <= x1);
    if (bv.length > 1) {
      const bmin = Math.min(...bv.map((p) => p.v));
      const bmax = Math.max(...bv.map((p) => p.v));
      const range = Math.max(bmax - bmin, 10);
      const bstep = Math.max(1, Math.floor(bv.length / 300));
      bgPath = bv
        .filter((_, k) => k % bstep === 0 || k === bv.length - 1)
        .map((p, k) => `${k ? 'L' : 'M'}${sx(p.x).toFixed(1)},${(PAD.top + ih * 0.35 + (1 - (p.v - bmin) / range) * ih * 0.6).toFixed(1)}`)
        .join(' ');
    }
  }

  // Steile Abschnitte: zusammenhängende Stücke gleicher Farbe als eigene Fläche und Linie
  const bandPaths: { color: string; area: string; line: string }[] = [];
  if (bands) {
    let run: typeof valid = [];
    let runColor: string | null = null;
    const flush = () => {
      if (runColor && run.length > 1) {
        const l = run.map((p, k) => `${k ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
        const a = `${l} L${sx(run[run.length - 1].x).toFixed(1)},${PAD.top + ih} L${sx(run[0].x).toFixed(1)},${PAD.top + ih} Z`;
        bandPaths.push({ color: runColor, area: a, line: l });
      }
    };
    for (const p of valid) {
      const col = bands[p.i] ?? null;
      if (col !== runColor) {
        if (runColor) run.push(p); // Stück bis zum nächsten Punkt verlängern, damit keine Lücke entsteht
        flush();
        run = [];
        runColor = col;
      }
      run.push(p);
    }
    flush();
  }

  const xAt = (px: number) => x0 + ((Math.min(Math.max(px, PAD.left), PAD.left + iw) - PAD.left) / iw) * spanX;

  const move = (e: GestureResponderEvent) => {
    const t = e.nativeEvent.touches;
    if (onZoom && t && t.length >= 2) {
      const a = t[0].locationX;
      const b = t[1].locationX;
      const span = Math.max(20, Math.abs(a - b));
      if (!pinch.current) {
        pinch.current = { span, center: xAt((a + b) / 2), x0, x1 };
        return;
      }
      const st = pinch.current;
      const width = Math.min(fullMax, Math.max(minWidth, ((st.x1 - st.x0) * st.span) / span));
      if (width >= fullMax * 0.98) return onZoom(null);
      // Die Stelle zwischen den Fingern bleibt unter den Fingern (so geht auch Verschieben mit zwei Fingern)
      const f = Math.min(1, Math.max(0, ((a + b) / 2 - PAD.left) / iw));
      let from = st.center - f * width;
      from = Math.max(0, Math.min(fullMax - width, from));
      onZoom([from, from + width]);
      return;
    }
    const dx = Math.abs(e.nativeEvent.pageX - start.current.x);
    if (dx > 5 && dx > Math.abs(e.nativeEvent.pageY - start.current.y)) hold(true);
    if (pinch.current) return; // nach dem Zoomen nicht gleich den Cursor springen lassen
    onCursor?.(indexAt(e.nativeEvent.locationX));
  };

  // Am PC folgt der Cursor der Maus, das Mausrad zoomt an der Mausposition
  const mouse = IS_WEB
    ? {
        onMouseMove: (e: { currentTarget: Element; clientX: number }) => onCursor?.(indexAt(e.clientX - e.currentTarget.getBoundingClientRect().left)),
        onMouseLeave: () => onRelease?.(),
      }
    : {};
  // Liefert, ob gezoomt wurde. Bei der ganzen Strecke rollt das Mausrad nach unten die Seite weiter.
  wheel.current = (e, left) => {
    if (!onZoom || (!xRange && e.deltaY >= 0)) return false;
    const width = Math.min(fullMax, Math.max(minWidth, (x1 - x0) * Math.exp(e.deltaY * 0.0015)));
    if (width >= fullMax * 0.98) onZoom(null);
    else {
      const at = xAt(e.clientX - left);
      const from = Math.max(0, Math.min(fullMax - width, at - ((at - x0) / spanX) * width));
      onZoom([from, from + width]);
    }
    return true;
  };

  const curRaw = cursor != null ? data[cursor] : null;
  const cur = curRaw && curRaw.x >= x0 && curRaw.x <= x1 ? curRaw : null;

  return (
    <View
      ref={wheelRef}
      {...mouse}
      onLayout={onLayout}
      // im Browser mit Touch: zwei Finger zoomen das Diagramm und nicht die ganze Seite
      style={[{ height: H }, IS_WEB && (onZoom || onCursor) && ({ touchAction: 'pan-y' } as object)]}
      onStartShouldSetResponder={() => !!(onCursor || onTap || onZoom)}
      onMoveShouldSetResponder={() => !!(onCursor || onZoom)}
      onResponderTerminationRequest={() => !onCursor && !onZoom}
      onResponderGrant={(e) => {
        pinch.current = null;
        start.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
        move(e);
      }}
      onResponderMove={move}
      onResponderStart={(e) => {
        if (onZoom && e.nativeEvent.touches?.length >= 2) hold(true);
      }}
      onResponderTerminate={() => {
        hold(false);
        onRelease?.();
        pinch.current = null;
      }}
      onResponderRelease={(e) => {
        hold(false);
        onRelease?.();
        if (pinch.current) {
          pinch.current = null;
          return;
        }
        onTap?.(indexAt(e.nativeEvent.locationX));
      }}
    >
      {w > 0 && (
        <Svg width={w} height={H} pointerEvents="none">
          {ticksY.map((t) => (
            <Line key={`g${t}`} x1={PAD.left} x2={w - PAD.right} y1={sy(t)} y2={sy(t)} stroke={colors.line} strokeWidth={1} strokeDasharray="3 4" />
          ))}
          {bgPath ? <Path d={bgPath} stroke={colors.muted} strokeWidth={2} fill="none" strokeOpacity={0.7} /> : null}
          {zero && <Line x1={PAD.left} x2={w - PAD.right} y1={sy(0)} y2={sy(0)} stroke={colors.muted} strokeWidth={1} />}
          {fill && <Path d={area} fill={color} fillOpacity={second ? 0.1 : 0.22} />}
          {fill && bandPaths.map((b, k) => (
            <Path key={`ba${k}`} d={b.area} fill={b.color} fillOpacity={0.45} />
          ))}
          <Path d={line} stroke={color} strokeWidth={2.5} fill="none" />
          {line2 ? <Path d={line2} stroke={second!.color} strokeWidth={2.5} fill="none" /> : null}
          {bandPaths.map((b, k) => (
            <Path key={`bl${k}`} d={b.line} stroke={b.color} strokeWidth={3} fill="none" />
          ))}
          {ticksY.map((t) => (
            <SvgText key={`t${t}`} x={PAD.left - 6} y={sy(t) + 4} fontSize={11} fill={colors.muted} textAnchor="end">
              {`${fmt(t)} ${unit}`}
            </SvgText>
          ))}
          {ticksX.map((f, k) => (
            <SvgText
              key={`x${f}`}
              x={PAD.left + f * iw}
              y={H - 6}
              fontSize={11}
              fill={colors.muted}
              textAnchor={k === 0 ? 'start' : k === ticksX.length - 1 ? 'end' : 'middle'}
            >
              {`${((x0 + f * spanX) / 1000).toLocaleString('de-DE', { maximumFractionDigits: xRange ? 2 : 1 })} km`}
            </SvgText>
          ))}
          {cur && (
            <>
              <Line x1={sx(cur.x)} x2={sx(cur.x)} y1={PAD.top - 8} y2={PAD.top + ih} stroke={colors.text} strokeWidth={1.5} />
              {cur.y != null && <Circle cx={sx(cur.x)} cy={sy(cur.y)} r={6} fill={color} stroke="#ffffff" strokeWidth={2} />}
              {second?.y[cursor!] != null && <Circle cx={sx(cur.x)} cy={sy(second.y[cursor!]!)} r={6} fill={second.color} stroke="#ffffff" strokeWidth={2} />}
            </>
          )}
        </Svg>
      )}
      {cur && label && w > 0 && (
        <View
          pointerEvents="none"
          style={[
            styles.tip,
            { backgroundColor: colors.text, left: Math.min(Math.max(sx(cur.x) - 80, 0), w - 160) },
          ]}
        >
          <Text style={{ color: colors.bg, fontSize: 13, fontWeight: '700', textAlign: 'center' }} numberOfLines={1}>
            {label(cursor!)}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tip: { position: 'absolute', top: -30, width: 160, paddingVertical: 4, borderRadius: 8 },
});

/**
 * Cursor im Diagramm, der ein paar Sekunden nach dem Loslassen wieder verschwindet.
 * Liefert [cursor, setzen, onRelease] – onRelease an ProfileChart weitergeben.
 */
export function useFadingCursor<T>(initial: T | null = null, ms = 3000) {
  const [value, setValue] = useState<T | null>(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const set = useCallback((v: T | null) => {
    stop();
    setValue(v);
  }, []);
  const onRelease = useCallback(() => {
    stop();
    timer.current = setTimeout(() => setValue(null), ms);
  }, [ms]);
  // Beim Öffnen mit vorgewähltem Cursor ebenfalls ausblenden
  useEffect(() => {
    if (initial != null) onRelease();
    return stop;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return [value, set, onRelease] as const;
}
