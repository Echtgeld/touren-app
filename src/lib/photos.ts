import * as MediaLibrary from 'expo-media-library';
import { useCallback, useEffect, useState } from 'react';

export type TourPhoto = { id: string; uri: string; t: number; lat: number | null; lon: number | null; width: number; height: number };

/** Fotos aus der Fotos-App, die während der Tour aufgenommen wurden. Bleiben in der Fotos-App, es wird nichts kopiert. */
export function useTourPhotos(start: number | null, end: number | null) {
  const [photos, setPhotos] = useState<TourPhoto[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'denied' | 'done'>('idle');

  const load = useCallback(
    async (ask: boolean) => {
      if (start == null || end == null) return;
      let perm = await MediaLibrary.getPermissionsAsync(false, ['photo']);
      if (perm.status !== 'granted' && ask) perm = await MediaLibrary.requestPermissionsAsync(false, ['photo']);
      if (perm.status !== 'granted') {
        if (ask) setStatus('denied');
        return;
      }
      setStatus('loading');
      const page = await MediaLibrary.getAssetsAsync({
        mediaType: MediaLibrary.MediaType.photo,
        createdAfter: start - 60_000,
        createdBefore: end + 60_000,
        sortBy: [[MediaLibrary.SortBy.creationTime, true]],
        first: 40,
      });
      const out: TourPhoto[] = [];
      for (const a of page.assets) {
        try {
          const info = await MediaLibrary.getAssetInfoAsync(a, { shouldDownloadFromNetwork: false });
          if (!info.localUri) continue;
          out.push({
            id: a.id,
            uri: info.localUri,
            t: a.creationTime,
            lat: info.location?.latitude ?? null,
            lon: info.location?.longitude ?? null,
            width: a.width,
            height: a.height,
          });
        } catch {
          // Foto nur in iCloud oder nicht lesbar
        }
      }
      setPhotos(out);
      setStatus('done');
    },
    [start, end],
  );

  useEffect(() => {
    load(false);
  }, [load]);

  return { photos, status, load };
}
