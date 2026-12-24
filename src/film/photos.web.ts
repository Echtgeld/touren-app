import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useState } from 'react';
import { Alert } from 'react-native';

import { exifTime } from './exif';
import { loadPhoto } from './engine';
import type { FilmPhoto } from './types';

/** Am PC wählt man die Fotos selbst aus, der Browser kommt nicht an die Fotos-App des iPhones. */
export function useFilmPhotos(_start: number | null, _end: number | null) {
  const [photos, setPhotos] = useState<FilmPhoto[]>([]);
  async function add() {
    const res = await DocumentPicker.getDocumentAsync({ multiple: true });
    if (res.canceled) return;
    const out: FilmPhoto[] = [];
    const bad: string[] = [];
    for (const a of res.assets) {
      try {
        await loadPhoto(a.uri);
        out.push({ id: a.uri, uri: a.uri, t: exifTime(await new File(a.uri).arrayBuffer()) });
      } catch {
        bad.push(a.name);
      }
    }
    if (out.length) setPhotos((old) => [...old, ...out]);
    if (bad.length) {
      Alert.alert(bad.length === 1 ? 'Ein Foto wurde nicht übernommen' : `${bad.length} Fotos wurden nicht übernommen`, `Der Browser kann diese Dateien nicht lesen: ${bad.join(', ')}.\nFotos im iPhone-Format HEIC bitte vorher als JPG speichern.`);
    }
  }
  return { photos, status: 'done' as const, add };
}

export const photoData = async (uri: string) => uri;
