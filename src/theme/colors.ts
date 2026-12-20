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

export const radius = { s: 9, m: 12, card: 16, l: 22, pill: 999 };

export const shadow = {
  shadowColor: '#101828',
  shadowOpacity: 0.08,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
};

/** Farben je Sportart, gedeckte Töne wie bei Komoot (Diagramm, Kalender, „Nach Sportart“) */
export const SPORT_PALETTE = ['#F1D48A', '#C8C66B', '#9E9C3C', '#A99BE3', '#6E9BF0', '#E585AA', '#7FC8B6', '#E8A26A'];
/** Schatten der Kartenknöpfe, kräftiger als bei Karten, damit sie sich von der Karte abheben */
export const mapShadow = {
  shadowColor: '#000000',
  shadowOpacity: 0.3,
  shadowRadius: 6,
  shadowOffset: { width: 0, height: 2 },
  elevation: 5,
};

export const sportColor = (i: number) => SPORT_PALETTE[i % SPORT_PALETTE.length];
