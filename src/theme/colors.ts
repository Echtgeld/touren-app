import { useColorScheme } from 'react-native';

import { IS_WEB } from '@/lib/platform';

// Farben an Komoot angelehnt (dunkel aus Screenshots abgelesen): warmes Grau, gelbgrüner Akzent. Hell/dunkel automatisch.
// Im hellen Modus ist der Akzent dunkler, damit Schrift und Symbole auf Weiß lesbar bleiben.
const light = {
  bg: '#F4F2EC',
  surface: '#FFFFFF',
  surface2: '#E9E6DC',
  text: '#1B1A16',
  muted: '#6D6A63',
  line: '#E5E2D9',
  accent: '#6A7114',
  accentSoft: '#EEF0CF',
  accentText: '#565C0E',
  danger: '#D64545',
  route: '#E8642C',
  /** Linie einer Tour auf Karten und in Vorschauen (blau wie bei Komoot, gleich wie beim Planen) */
  track: '#2F6FDE',
  /** Höhenprofil ohne starke Steigung */
  elevation: '#7DA534',
  /** Knöpfe auf Karten wie bei Komoot: leicht durchscheinend, kaum sichtbarer Rand, kein Schatten */
  mapButton: 'rgba(255,255,255,0.78)',
  mapButtonBorder: 'rgba(0,0,0,0.08)',
  /** Symbol eines eingeschalteten Kartenknopfs (blau wie der Standortpunkt) */
  mapButtonActive: '#1F62D6',
  onAccent: '#FFFFFF',
};

const dark: typeof light = {
  bg: '#1B1A16',
  surface: '#32312F',
  surface2: '#454442',
  text: '#EEEDE9',
  muted: '#ABA9A4',
  line: '#4A4947',
  accent: '#C1C054',
  accentSoft: '#4A4A2A',
  accentText: '#D3D67C',
  danger: '#FF8A75',
  route: '#F98F52',
  track: '#2F6FDE',
  elevation: '#88AD3C',
  mapButton: 'rgba(40,39,37,0.66)',
  mapButtonBorder: 'rgba(255,255,255,0.10)',
  mapButtonActive: '#8AB8FF',
  onAccent: '#1B1A16',
};

/** Punkte einer Route auf der Karte wie bei Komoot, die Beschriftung darauf ist dunkel */
export const POINT = { start: '#B1B88F', via: '#EEEDE9', end: '#F9BF99', text: '#1B1A16' };

export type Colors = typeof light;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}

/** Farbregel für Vergleiche: grün = besser als vorher oder Bestwert, grau = schlechter oder gleich, nie rot */
export const trendColor = (c: Colors, better: boolean) => (better ? c.accentText : c.muted);

export const useDark = () => useColorScheme() === 'dark';

export const radius = { s: 9, m: 12, card: 16, l: 22, pill: 999 };

/** Abstand aller schwebenden Fenster und Knöpfe zum Bildschirmrand, seitlich und unten gleich */
/** Breite der Spalte neben der Karte in der PC-Ansicht, auf allen Seiten gleich */
export const SIDE_WIDTH = 460;
export const FLOAT_GAP = 12;
/** Durchmesser der runden Knöpfe auf Karten, für den Finger größer als für die Maus */
export const MAP_BUTTON = IS_WEB ? 32 : 40;
/** Symbole in den Kartenknöpfen */
export const MAP_ICON = IS_WEB ? 16 : 20;
/** Der Finger trifft auch knapp daneben: mindestens 44 Punkte Tippfläche */
export const MAP_BUTTON_SLOP = IS_WEB ? 6 : 4;
/** Oberkante der Knöpfe oben auf der Karte. Der sichere Bereich reicht am iPhone tiefer als Uhr und Akku. */
export const mapTop = (inset: number) => (inset >= 40 ? inset - 6 : inset + 8);
/** Form aller runden Kartenknöpfe */
export const mapButtonBox = { width: MAP_BUTTON, height: MAP_BUTTON, borderRadius: MAP_BUTTON / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center' } as const;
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

/** Kräftiger Schatten für farbige Knöpfe über Karten */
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
