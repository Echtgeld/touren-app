import { File, Paths } from 'expo-file-system';
import { useImperativeHandle, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import type { FilmEvent } from './engine';
import { FILM_PAGE } from './page';
import { photoData } from './photos';
import type { FilmViewProps, FilmViewRef } from './types';

// https, damit das iPhone der Seite das Erstellen von Videos erlaubt. Die Adresse wird nie aufgerufen.
const SOURCE = { html: FILM_PAGE, baseUrl: 'https://film.summit.invalid/' };

type Message = FilmEvent | { type: 'geladen' } | { type: 'teil'; first: boolean; last: boolean; data: string };

/** Zeichnet den Film am iPhone in einem WebView und speichert ihn als Datei. Für den Browser gilt FilmView.web.tsx. */
export function FilmView({ ref, photos, onReady, onEvent, onFile, fileName }: FilmViewProps) {
  const web = useRef<WebView>(null);
  const sent = useRef(new Set<string>());
  const turn = useRef(0);

  const call = (name: string, ...args: unknown[]) => web.current?.injectJavaScript(`summitFilm.${name}(${args.map((a) => JSON.stringify(a)).join(',')});true;`);

  useImperativeHandle(ref, (): FilmViewRef => ({
    start: async (data) => {
      const mine = ++turn.current;
      for (const { id } of data.photos) {
        const photo = photos.find((p) => p.id === id);
        if (!photo || sent.current.has(id)) continue;
        try {
          const url = await photoData(photo.uri);
          if (mine !== turn.current) return; // inzwischen wurde etwas anderes gewählt
          sent.current.add(id);
          call('photo', id, url);
        } catch {
          // Foto nicht lesbar (z. B. nur in iCloud): Film ohne dieses Foto
        }
      }
      if (mine === turn.current) call('start', data);
    },
    toggle: () => call('toggle'),
    pause: () => call('pause'),
    render: () => call('render'),
    cancel: () => call('cancel'),
  }));

  function onMessage(e: WebViewMessageEvent) {
    const m = JSON.parse(e.nativeEvent.data) as Message;
    if (m.type === 'geladen') {
      sent.current.clear();
      onReady();
    } else if (m.type === 'teil') {
      try {
        const file = new File(Paths.cache, fileName);
        if (m.first && file.exists) file.delete();
        file.write(m.data, { encoding: 'base64', append: !m.first });
        if (m.last) onFile(file.uri, file.size);
      } catch (err) {
        onEvent({ type: 'fehler', text: `Die Datei konnte nicht gespeichert werden. Ist genug Speicher frei?\n${String(err)}` });
      }
    } else onEvent(m);
  }

  return (
    <WebView
      ref={web}
      source={SOURCE}
      originWhitelist={['*']}
      onMessage={onMessage}
      scrollEnabled={false}
      bounces={false}
      style={[StyleSheet.absoluteFill, { backgroundColor: 'transparent' }]}
      // iOS hat die Seite wegen Speichermangel beendet
      onContentProcessDidTerminate={() => {
        onEvent({ type: 'fehler', text: 'Das iPhone hatte nicht genug Arbeitsspeicher frei. Schließe andere Apps und versuche es noch einmal.' });
        web.current?.reload();
      }}
    />
  );
}
