/** Unterschiede zwischen iPhone-App und PC-Seite. Für den Browser gilt platform.web.ts. */
export const IS_WEB = false as boolean;

/** true in der breiten PC-Ansicht mit Seitenleiste */
export const usePcLayout = () => false as boolean;

/** Breite der Seiten in der PC-Ansicht (Listen und Karten sollen nicht über den ganzen Bildschirm laufen) */
export const PAGE = {};

/** Platz, den ein Scrollbalken neben dem Inhalt braucht. Am iPhone liegt er schmal darüber. */
export const SCROLLBAR = 0;

export const NO_LOCATION = 'Erlaube Summit den Standort in den iPhone-Einstellungen.';

/** Zusatz für jeden `Switch`: Im Browser wäre der Knopf eingeschaltet sonst türkis */
export const SWITCH: object = {};
