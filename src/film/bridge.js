// Verbindung zwischen der App und dem Film im WebView (wird von scripts/film-page.mjs eingebaut).
/* global engine, maplibregl, Mp4Muxer */
const send = (m) => window.ReactNativeWebView.postMessage(JSON.stringify(m));
const images = new Map();
let film = null;

window.onerror = (text) => send({ type: 'fehler', text: String(text) });

// Aufträge der App nacheinander abarbeiten, damit Fotos vor dem Film geladen sind
let queue = Promise.resolve();
const next = (fn) => {
  queue = queue.then(fn).catch((e) => send({ type: 'fehler', text: String((e && e.message) || e) }));
};

const base64 = (bytes) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result.slice(r.result.indexOf(',') + 1));
  r.onerror = () => reject(r.error);
  r.readAsDataURL(new Blob([bytes]));
});

window.summitFilm = {
  photo: (id, url) => next(async () => {
    try {
      images.set(id, await engine.loadPhoto(url));
    } catch {
      // unlesbares Foto weglassen
    }
  }),
  start: (data) => next(() => {
    if (film) film.destroy();
    film = engine.createFilm(document.getElementById('film'), { maplibregl, Mp4Muxer }, data, images, send);
  }),
  toggle: () => film && film.toggle(),
  pause: () => film && film.pause(),
  cancel: () => film && film.cancel(),
  render: async () => {
    const buffer = film && (await film.render());
    if (!buffer) return;
    // Die App bekommt die Datei in Stücken. Durch 3 teilbar, damit sich base64 nahtlos aneinanderhängen lässt
    const size = 3 * 400000;
    try {
      for (let i = 0; i < buffer.byteLength; i += size) {
        send({ type: 'teil', first: i === 0, last: i + size >= buffer.byteLength, data: await base64(buffer.slice(i, i + size)) });
      }
    } catch (e) {
      send({ type: 'fehler', text: String(e) });
    }
  },
};
send({ type: 'geladen' });
