import { useLayout } from '@/web/viewMode';

export const IS_WEB = true as boolean;
export const usePcLayout = () => useLayout() === 'pc';
export const PAGE = { width: '100%', maxWidth: 900, alignSelf: 'center' } as const;
/** Breite des Scrollbalkens, wie in public/index.html */
export const SCROLLBAR = 8;
export const NO_LOCATION = 'Erlaube der Seite im Browser den Zugriff auf den Standort. Ohne Standort tippst du den Start auf der Karte an.';

/** Zusatz für jeden `Switch`: Im Browser wäre der Knopf eingeschaltet sonst türkis */
export const SWITCH: object = { activeThumbColor: '#fff' };
