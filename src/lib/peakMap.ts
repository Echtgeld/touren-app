import type { Peak } from './peaks';

/** Größe eines Feldes in Bildschirmpunkten: Darin steht höchstens ein Gipfel, der höchste */
const CELL = 46;
/** Ab dieser Zoomstufe werden alle Gipfel gezeigt */
const ALL_ZOOM = 13;

/**
 * Gipfel für die Karte ausdünnen: je Feld nur der höchste. So bleiben sie über den ganzen Ausschnitt
 * verteilt, statt sich im höchsten Gebirge zu drängen. Die Felder hängen an der Erde und nicht am
 * Bildschirm, damit beim Verschieben keine Gipfel verschwinden. `peaks` muss nach Höhe sortiert sein.
 */
export function thinPeaks(peaks: Peak[], zoom: number): Peak[] {
  if (zoom >= ALL_ZOOM) return peaks;
  // in halben Zoomstufen, damit sich die Auswahl beim Zoomen nicht ständig ändert
  const size = (CELL * 360) / (512 * 2 ** (Math.floor(zoom * 2) / 2));
  // Breite in Mercator, sonst wären die Felder im Norden und Süden verschieden groß
  const y = (lat: number) => (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI;
  const seen = new Set<string>();
  return peaks.filter((p) => {
    const k = `${Math.floor(p.lon / size)},${Math.floor(y(p.lat) / size)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Abstand in Metern (flache Näherung, reicht für Anzeige und Sortierung) */
export function peakDist(from: readonly [number, number], p: { lon: number; lat: number }) {
  const k = Math.cos((((from[1] + p.lat) / 2) * Math.PI) / 180) * 111_320;
  return Math.hypot((from[0] - p.lon) * k, (from[1] - p.lat) * 110_574);
}
