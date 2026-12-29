import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { useTourPhotos } from '@/lib/photos';
import type { FilmPhoto } from './types';

/** Fotos für den Film: am iPhone die aus der Fotos-App, die während der Tour entstanden sind */
export function useFilmPhotos(start: number | null, end: number | null) {
  const { photos, status, load } = useTourPhotos(start, end);
  return { photos: photos as FilmPhoto[], status, add: () => load(true) };
}

/** Foto verkleinert als JPEG-Text für den WebView. Wandelt auch das iPhone-Format HEIC um. */
export async function photoData(uri: string): Promise<string> {
  const image = await ImageManipulator.manipulate(uri).renderAsync();
  const f = Math.min(1, 1400 / Math.max(image.width, image.height));
  const small = await ImageManipulator.manipulate(image).resize({ width: Math.round(image.width * f) }).renderAsync();
  const out = await small.saveAsync({ base64: true, format: SaveFormat.JPEG, compress: 0.85 });
  return `data:image/jpeg;base64,${out.base64}`;
}
