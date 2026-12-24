/** Sortierung einer Liste, gespeichert als „Kriterium:Richtung“, z. B. `distanz:auf` */
export type SortDir = 'auf' | 'ab';
export type Sorting = { by: string; dir: SortDir };
/** `dir`: Richtung, mit der das Kriterium nach dem Auswählen startet */
export type SortField = { id: string; label: string; dir: SortDir };

export const TOUR_SORTS: readonly SortField[] = [
  { id: 'datum', label: 'Datum', dir: 'ab' },
  { id: 'name', label: 'Name', dir: 'auf' },
  { id: 'distanz', label: 'Distanz', dir: 'auf' },
  { id: 'dauer', label: 'Dauer', dir: 'auf' },
  { id: 'aufstieg', label: 'Aufstieg', dir: 'auf' },
  { id: 'sterne', label: 'Sterne', dir: 'ab' },
];
export const PEAK_SORTS: readonly SortField[] = [
  { id: 'distanz', label: 'Distanz', dir: 'auf' },
  { id: 'hoehe', label: 'Höhe', dir: 'ab' },
];

/** Früher stand die Richtung im Namen des Kriteriums */
const OLD: Record<string, string> = { neu: 'datum:ab', alt: 'datum:auf', 'name-za': 'name:ab' };

/** Gespeicherten Wert lesen. Unbekanntes und Fehlendes ergibt das erste Kriterium. */
export function parseSort(saved: string | null | undefined, fields: readonly SortField[]): Sorting {
  const [by, dir] = (OLD[saved ?? ''] ?? saved ?? '').split(':');
  const f = fields.find((x) => x.id === by) ?? fields[0];
  return { by: f.id, dir: f.id === by && (dir === 'auf' || dir === 'ab') ? dir : f.dir };
}

export const sortText = (s: Sorting) => `${s.by}:${s.dir}`;

/** Vergleich in der gewählten Richtung. `cmp` vergleicht aufsteigend, `tie` entscheidet bei Gleichstand unabhängig von der Richtung. */
export function sorter<T>(dir: SortDir, cmp: (a: T, b: T) => number, tie?: (a: T, b: T) => number) {
  const f = dir === 'auf' ? 1 : -1;
  return (a: T, b: T) => f * cmp(a, b) || (tie ? tie(a, b) : 0);
}
