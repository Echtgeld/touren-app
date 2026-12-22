import { useColorScheme } from 'react-native';

// Farben wie in der Einkaufsliste: hell/dunkel automatisch, grüner Akzent, weiße Karten.
const light = {
  bg: '#F2F3F5',
  surface: '#FFFFFF',
  surface2: '#F2F4F1',
  text: '#1B1D1F',
  muted: '#6F7479',
  line: '#E7E9EC',
  accent: '#3F8F4B',
  accentSoft: '#E4F1E5',
  accentText: '#2D6B37',
  danger: '#D64545',
  route: '#E8642C',
  /** Linie einer Tour auf Karten und in Vorschauen (blau wie bei Komoot, gleich wie beim Planen) */
  track: '#2F6FDE',
  /** runde Knöpfe auf Karten: deutlich abgesetzt von der Karte */
  mapButton: '#FFFFFF',
  mapButtonBorder: 'rgba(0,0,0,0.12)',
  onAccent: '#FFFFFF',
};

const dark: typeof light = {
  bg: '#0F1112',
  surface: '#1B1E20',
  surface2: '#25292B',
  text: '#EEF0F1',
  muted: '#9AA1A6',
  line: '#2C3033',
  accent: '#5CB86A',
  accentSoft: '#1F3324',
  accentText: '#8FD49A',
  danger: '#FF6B6B',
  route: '#FF7A3D',
  track: '#2F6FDE',
  mapButton: '#30353A',
  mapButtonBorder: 'rgba(255,255,255,0.28)',
  onAccent: '#FFFFFF',
};

export type Colors = typeof light;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}

export const useDark = () => useColorScheme() === 'dark';

export const radius = { s: 9, m: 12, card: 16, l: 22, pill: 999 };

/** Abstand aller schwebenden Fenster und Knöpfe zum Bildschirmrand, seitlich und unten gleich */
export const FLOAT_GAP = 12;
/** Durchmesser der runden Knöpfe auf Karten */
export const MAP_BUTTON = 40;
/** Schwebendes Fenster am unteren Bildschirmrand, unten runder, passend zu den Ecken des iPhones */
export const floatPanel = {
  position: 'absolute', left: FLOAT_GAP, right: FLOAT_GAP, bottom: FLOAT_GAP,
  borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, borderBottomLeftRadius: 34, borderBottomRightRadius: 34,
} as const;

export const shadow = {
  shadowColor: '#101828',
  shadowOpacity: 0.08,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
};

/** Schatten der Kartenknöpfe, kräftiger als bei Karten, damit sie sich von der Karte abheben */
export const mapShadow = {
  shadowColor: '#000000',
  shadowOpacity: 0.3,
  shadowRadius: 6,
  shadowOffset: { width: 0, height: 2 },
  elevation: 5,
};

/** Farben je Sportart (nach Symbol) wie in der Statistik von Komoot, aus einem Screenshot abgelesen */
const KOMOOT_SPORT: Record<string, string> = {
  mtb: '#F2D586',
  hike: '#BFC265',
  alpine: '#9D9D3D',
  run: '#A69DE5',
  road: '#779BF4',
  bike: '#E07F9F',
};
/** für weitere Sportarten, wenn es bei Komoot keine Farbe gibt oder sie schon vergeben ist */
const MORE_SPORT = ['#7FC8B6', '#E8A26A', '#7DB7DE', '#C99A7A', '#D58AD0', '#8FBF7F'];

/** Farbe je Sportart für Diagramm, Kalender und „Nach Sportart“, jede Farbe möglichst nur einmal */
export function sportColors(sports: { id: string; icon: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  const used = new Set<string>();
  let k = 0;
  for (const s of sports) {
    const own = KOMOOT_SPORT[s.icon];
    out[s.id] = own && !used.has(own) ? own : MORE_SPORT[k++ % MORE_SPORT.length];
    used.add(out[s.id]);
  }
  return out;
}
