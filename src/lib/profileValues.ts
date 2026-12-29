import { clock, duration, kmExact, kmh, meters } from '@/lib/format';
import { gradeAt, type ProfilePoint } from '@/lib/geo';

type Num = number | null;
type Value = { label: string; value: string };

const grade = (g: Num) => (g == null ? '–' : `${g.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`);

/**
 * Vier Werte über einem Diagramm, in der Kachel und in der großen Ansicht dieselben: ohne Cursor die der ganzen Tour,
 * mit Cursor die an dieser Stelle. Am Cursor selbst steht deshalb nichts.
 */
export function elevationValues(points: ProfilePoint[], cursor: Num, all: { ascent: Num; descent: Num; max: Num; min: Num }, /** Planung: noch keine Zeiten, dafür der Rest bis zum Ziel */ planned?: boolean): Value[] {
  const p = cursor == null ? null : points[cursor];
  if (!p) {
    return [
      { label: 'Aufstieg', value: meters(all.ascent) },
      { label: 'Abstieg', value: meters(all.descent) },
      { label: 'Max. Höhe', value: meters(all.max) },
      { label: 'Min. Höhe', value: meters(all.min) },
    ];
  }
  return [
    ...(planned ? [] : [timeAt(points, p)]),
    { label: 'Distanz', value: kmExact(p.d) },
    ...(planned ? [{ label: 'Bis Ziel', value: kmExact(points[points.length - 1].d - p.d) }] : []),
    { label: 'Höhe', value: meters(p.ele) },
    { label: 'Steigung', value: grade(steepness(points, cursor!)) },
  ];
}

export function speedValues(points: ProfilePoint[], cursor: Num, all: { moving_time: number; total_time: number; avg_speed: number; max_speed: number }): Value[] {
  const p = cursor == null ? null : points[cursor];
  if (!p) {
    return [
      { label: 'Zeit', value: duration(all.moving_time) },
      { label: 'Gesamtzeit', value: duration(all.total_time) },
      { label: 'Ø-Tempo', value: kmh(all.avg_speed) },
      { label: 'Max. Tempo', value: kmh(all.max_speed) },
    ];
  }
  return [timeAt(points, p), { label: 'Distanz', value: kmExact(p.d) }, { label: 'Tempo', value: kmh(p.speed) }, { label: 'Höhe', value: meters(p.ele) }];
}

/** Bei Planungen liegen die Punkte oft weiter auseinander, dann über ein längeres Stück gemittelt */
const steepness = (points: ProfilePoint[], i: number) => gradeAt(points, i) ?? gradeAt(points, i, 100) ?? gradeAt(points, i, 250);
const timeAt = (points: ProfilePoint[], p: ProfilePoint) => ({ label: 'Zeit', value: clock((p.t - points[0].t) / 1000) });
