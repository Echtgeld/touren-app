import { IS_WEB } from './platform';

export type Box = [number, number, number, number];
export type MapPadding = { top: number; bottom: number; left: number; right: number };

/** Weiter hinein zoomt „ganze Tour zeigen“ nicht: Der Maßstab (höchstens 72 Punkte breit) steht dann auf 100 m */
const MIN_METERS_PER_POINT = 1.45;
const METERS_PER_DEGREE = 111_320;

/** Rechteck um Punkte [lon, lat], null ohne Punkte */
export function boxOf(points: readonly (readonly (number | undefined)[])[]): Box | null {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x = NaN, y = NaN] of points) {
    w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y);
  }
  return Number.isFinite(w) ? [w, s, e, n] : null;
}

/**
 * Rechteck für fitBounds. Sehr kurze Touren werden so weit vergrößert, dass die Karte nicht zu nah
 * heranzoomt. (Am PC begrenzt das der Kartenersatz selbst, siehe MAX_FIT_ZOOM.)
 */
export function fitBox([w, s, e, n]: Box, map: { width: number; height: number }, pad: MapPadding): Box {
  if (IS_WEB) return [w, s, e, n];
  const lat = (s + n) / 2;
  const lon = (w + e) / 2;
  const dx = (Math.max(50, map.width - pad.left - pad.right) * MIN_METERS_PER_POINT) / (METERS_PER_DEGREE * Math.cos((lat * Math.PI) / 180));
  const dy = (Math.max(50, map.height - pad.top - pad.bottom) * MIN_METERS_PER_POINT) / METERS_PER_DEGREE;
  // Eine Richtung reicht: Ist die Tour in einer schon groß genug, bestimmt die den Zoom
  if (e - w >= dx || n - s >= dy) return [w, s, e, n];
  return [lon - dx / 2, lat - dy / 2, lon + dx / 2, lat + dy / 2];
}
