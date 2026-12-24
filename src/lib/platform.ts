/** Unterschiede zwischen iPhone-App und PC-Seite. Für den Browser gilt platform.web.ts. */
export const IS_WEB = false as boolean;

/** true in der breiten PC-Ansicht mit Seitenleiste */
export const usePcLayout = () => false as boolean;

/** Breite der Seiten in der PC-Ansicht (Listen und Karten sollen nicht über den ganzen Bildschirm laufen) */
export const PAGE = {};

export const NO_LOCATION = 'Erlaube Summit den Standort in den iPhone-Einstellungen.';
