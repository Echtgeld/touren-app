import { Appearance } from 'react-native';

import { getSetting, setSetting } from '@/lib/db';

export type ThemeMode = 'auto' | 'hell' | 'dunkel';

export function getThemeMode(): ThemeMode {
  return (getSetting('theme') as ThemeMode | null) ?? 'auto';
}

/** Hell/Dunkel fest einstellen oder dem iPhone folgen */
export function applyThemeMode(mode: ThemeMode = getThemeMode()) {
  Appearance.setColorScheme(mode === 'hell' ? 'light' : mode === 'dunkel' ? 'dark' : 'unspecified');
}

export function setThemeMode(mode: ThemeMode) {
  setSetting('theme', mode);
  applyThemeMode(mode);
}
