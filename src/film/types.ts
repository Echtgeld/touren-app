import type { FilmData, FilmEvent } from './engine';

export type FilmPhoto = { id: string; /** Adresse für die Vorschau in der App */ uri: string; /** Aufnahmezeit, null = unbekannt */ t: number | null };

export type FilmViewRef = {
  /** Film neu aufsetzen, die Vorschau läuft danach von selbst los */
  start: (data: FilmData) => void;
  toggle: () => void;
  pause: () => void;
  render: () => void;
  cancel: () => void;
};

export type FilmViewProps = {
  ref: React.Ref<FilmViewRef>;
  /** Fotos, die im Film vorkommen können */
  photos: FilmPhoto[];
  onReady: () => void;
  onEvent: (e: FilmEvent) => void;
  /** fertige Videodatei */
  onFile: (uri: string, bytes: number) => void;
  fileName: string;
};
