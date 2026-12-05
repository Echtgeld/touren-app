import { BUILD_DATE, BUILD_NUMBER } from '@/buildInfo';

/** z. B. „00.00.52“ – wie in der Einkaufsliste, jede Stelle zweistellig. Die letzte Zahl zählt mit jedem Bau hoch. */
export const APP_VERSION = ['0', '0', String(BUILD_NUMBER)].map((n) => n.padStart(2, '0')).join('.');
export const APP_BUILD_DATE = BUILD_DATE;
