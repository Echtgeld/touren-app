import type { ProfilePoint } from './geo';

export type ProfileKind = {
  id: 'hoehe' | 'tempo';
  label: string;
  unit: string;
  minRange: number;
  decimals: number;
  value: (p: ProfilePoint) => number | null;
};

export const PROFILE_KINDS: ProfileKind[] = [
  { id: 'hoehe', label: 'Höhenprofil', unit: 'm', minRange: 10, decimals: 0, value: (p) => p.ele },
  { id: 'tempo', label: 'Geschwindigkeit', unit: 'km/h', minRange: 5, decimals: 0, value: (p) => (p.speed == null ? null : p.speed * 3.6) },
];
