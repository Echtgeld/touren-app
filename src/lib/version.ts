import { BUILD_DATE, BUILD_NUMBER } from '@/buildInfo';

/** z. B. „00.00.52“ – wie in der Einkaufsliste, jede Stelle zweistellig. Die letzte Zahl zählt mit jedem Bau hoch. */
const APP_VERSION = ['0', '0', String(BUILD_NUMBER)].map((n) => n.padStart(2, '0')).join('.');

/**
 * Text der Versionsanzeige. Die PC-Seite wird nicht auf GitHub gebaut und hat deshalb keine Laufnummer,
 * sie zeigt Datum und Uhrzeit ihres Baus (scripts/web-vendor.mjs).
 */
export const VERSION_TEXT = BUILD_NUMBER ? `Version ${APP_VERSION}${BUILD_DATE ? ` · ${BUILD_DATE}` : ''}` : BUILD_DATE ? `PC-Version ${BUILD_DATE}` : 'Testversion';
