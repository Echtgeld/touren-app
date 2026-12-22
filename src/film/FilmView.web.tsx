import type * as GL from 'maplibre-gl';
import * as Mp4Muxer from 'mp4-muxer';
import { useEffect, useImperativeHandle, useRef } from 'react';

import { register } from '@/web/shims/fileSystem';
import { createFilm, type Film, loadPhoto } from './engine';
import type { FilmViewProps, FilmViewRef } from './types';

declare const maplibregl: typeof GL;

/** Zeichnet den Film am PC direkt in der Seite */
export function FilmView({ ref, photos, onReady, onEvent, onFile, fileName }: FilmViewProps) {
  const box = useRef<HTMLDivElement>(null);
  const film = useRef<Film | null>(null);
  const images = useRef(new Map<string, HTMLCanvasElement>());
  const turn = useRef(0);
  const cb = useRef({ onEvent, onFile });
  cb.current = { onEvent, onFile };

  useImperativeHandle(ref, (): FilmViewRef => ({
    start: async (data) => {
      const mine = ++turn.current;
      for (const { id } of data.photos) {
        const photo = photos.find((p) => p.id === id);
        if (photo && !images.current.has(id)) images.current.set(id, await loadPhoto(photo.uri));
      }
      if (mine !== turn.current || !box.current) return;
      film.current?.destroy();
      film.current = createFilm(box.current, { maplibregl, Mp4Muxer }, data, images.current, (e) => cb.current.onEvent(e));
    },
    toggle: () => film.current?.toggle(),
    pause: () => film.current?.pause(),
    render: async () => {
      const buffer = await film.current?.render();
      if (buffer) cb.current.onFile(register(new Blob([buffer], { type: 'video/mp4' }), fileName), buffer.byteLength);
    },
    cancel: () => film.current?.cancel(),
  }));

  useEffect(() => {
    onReady();
    return () => {
      turn.current++;
      film.current?.destroy();
      film.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={box} data-film="" style={{ position: 'absolute', inset: 0, overflow: 'hidden' }} />;
}
