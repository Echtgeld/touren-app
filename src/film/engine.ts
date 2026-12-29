import type * as GL from 'maplibre-gl';
import type * as Mp4 from 'mp4-muxer';

/**
 * Zeichnet den Film zu einer Tour: Karte (MapLibre GL JS), darüber Route, Höhenprofil, Fotos und Werte.
 * Läuft in einem Browser: am PC direkt in der Seite, am iPhone in einem WebView (siehe scripts/film-page.mjs).
 * Deshalb darf diese Datei nur Typen importieren, Karte und MP4-Bibliothek kommen als Parameter herein.
 *
 * Jedes Bild hängt nur vom Zeitpunkt t ab. Die Vorschau spielt t in Echtzeit ab, beim Erstellen wird
 * Bild für Bild gezeichnet und jeweils gewartet, bis die Karte vollständig geladen ist.
 */

/** Punkt der Spur: d = Distanz in m, gap = davor war eine Pause mit Ortswechsel (keine Linie zeichnen) */
export type FilmPoint = { lon: number; lat: number; d: number; ele: number | null; gap?: boolean; /** Anzeige an dieser Stelle: Distanz, Höhe, Zeit */ text: [string, string, string] };

export type FilmData = {
  title: string;
  sub: string;
  track: FilmPoint[];
  /** vier Werte für das Schlussbild */
  stats: { label: string; value: string }[];
  peaks: { name: string; ele: string | null; lon: number; lat: number; d: number }[];
  /** Fotos nach Distanz sortiert, die Bilder kommen vorher über addPhoto */
  photos: { id: string; d: number }[];
  mapStyle: string | object;
  attribution: string;
  wide: boolean;
  /** Länge in Sekunden ohne Fotos */
  seconds: number;
  colors: { track: string; elevation: string; start: string; end: string };
};

export type FilmEvent =
  | { type: 'bereit'; seconds: number }
  | { type: 'laeuft'; on: boolean }
  | { type: 'fortschritt'; part: number }
  | { type: 'fertig'; codec: string; missing: number }
  | { type: 'abgebrochen' }
  | { type: 'fehler'; text: string };

type Deps = { maplibregl: Pick<typeof GL, 'Map'>; Mp4Muxer: typeof Mp4 };
type XY = [number, number];
type View = { c: XY; zoom: number; bearing: number; pitch: number; top: number; bottom: number };

export const FPS = 30;
/** Bild in Punkten, gezeichnet wird doppelt so fein: 1080 × 1920 bzw. 1920 × 1080 */
const SCALE = 2;
const INTRO = 3.8;
const OUTRO = 5.2;
export const PHOTO_SECONDS = 2.6;
/** Größer nimmt der Teilen-Dialog von Chrome und Edge keine Datei an (Grenze 50 MB), lange Filme werden deshalb etwas stärker komprimiert */
const MAX_BYTES = 44e6;
const FONT = '-apple-system, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const PEAK = '#8A5A2B';
const TEXT = '#FFFFFF';
const MUTED = 'rgba(255,255,255,0.68)';

export const filmSeconds = (seconds: number, photos: number) => seconds + photos * PHOTO_SECONDS;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const smooth = (u: number) => { const x = clamp(u); return x * x * (3 - 2 * x); };
/** gleichmäßige Fahrt mit sanftem Anfahren und Bremsen, r = Anteil der Rampe */
function travel(u: number, r: number) {
  const x = clamp(u);
  const v = 1 / (1 - r);
  if (x < r) return (v * x * x) / (2 * r);
  if (x > 1 - r) return 1 - (v * (1 - x) ** 2) / (2 * r);
  return v * (x - r / 2);
}

const merc = (lon: number, lat: number): XY => [(lon + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2];
const unmerc = ([x, y]: XY): XY => [x * 360 - 180, (Math.atan(Math.exp((1 - 2 * y) * Math.PI)) * 360) / Math.PI - 90];

export function createFilm(box: HTMLElement, { maplibregl, Mp4Muxer }: Deps, data: FilmData, images: Map<string, HTMLCanvasElement>, emit: (e: FilmEvent) => void) {
  const W = data.wide ? 960 : 540;
  const H = data.wide ? 540 : 960;
  const { track, colors } = data;
  const n = track.length;
  const total = track[n - 1].d || 1;
  const pts = track.map((p) => merc(p.lon, p.lat));
  const photos = data.photos.filter((p) => images.has(p.id));

  /* ---------- Ablauf ---------- */

  const moveSeconds = Math.max(4, data.seconds - INTRO - OUTRO);
  type Step = { t0: number; t1: number; d0: number; d1: number; photo?: number };
  const steps: Step[] = [];
  let tEnd = INTRO - 0.2;
  let dAt = 0;
  const go = (d: number) => {
    const s = (moveSeconds * (d - dAt)) / total;
    if (s > 0) steps.push({ t0: tEnd, t1: tEnd + s, d0: dAt, d1: d });
    tEnd += Math.max(0, s);
    dAt = Math.max(dAt, d);
  };
  photos.forEach((p, i) => {
    // Fotos vom selben Fleck folgen direkt aufeinander
    if (p.d - dAt > total * 0.015) go(Math.min(p.d, total));
    steps.push({ t0: tEnd, t1: tEnd + PHOTO_SECONDS, d0: dAt, d1: dAt, photo: i });
    tEnd += PHOTO_SECONDS;
  });
  go(total);
  const moveStart = INTRO - 0.2;
  const outroAt = tEnd + 0.3;
  const seconds = tEnd + OUTRO;

  function stepAt(t: number): { d: number; photo: number | null; u: number } {
    if (t <= moveStart) return { d: 0, photo: null, u: 0 };
    for (const s of steps) {
      if (t >= s.t1) continue;
      const u = (t - s.t0) / (s.t1 - s.t0);
      if (s.photo != null) return { d: s.d0, photo: s.photo, u };
      return { d: lerp(s.d0, s.d1, travel(u, Math.min(0.4, 0.6 / (s.t1 - s.t0)))), photo: null, u };
    }
    return { d: total, photo: null, u: 0 };
  }

  /** Index des letzten Punkts bis zur Distanz d */
  function indexAt(d: number) {
    let a = 0;
    let b = n - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (track[m].d <= d) a = m;
      else b = m - 1;
    }
    return a;
  }
  function posAt(d: number): XY {
    const i = indexAt(d);
    if (i >= n - 1) return pts[n - 1];
    const u = track[i + 1].gap ? 0 : clamp((d - track[i].d) / Math.max(1e-6, track[i + 1].d - track[i].d));
    return [lerp(pts[i][0], pts[i + 1][0], u), lerp(pts[i][1], pts[i + 1][1], u)];
  }

  /* ---------- Kamera ---------- */

  const PAD_TOP = 40;
  const PANEL = data.wide ? { intro: 112, live: 124, outro: 176 } : { intro: 142, live: 184, outro: 268 };
  const BOTTOM = 34; // unter dem Feld steht die Quellenangabe
  const padFor = (h: number) => h + BOTTOM;

  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const west = Math.min(...xs), east = Math.max(...xs), north = Math.min(...ys), south = Math.max(...ys);
  const middle: XY = [(west + east) / 2, (north + south) / 2];
  function overview(panel: number): View {
    const bottom = padFor(panel);
    const w = W - 90;
    const h = H - PAD_TOP - bottom - 70;
    const zoom = Math.min(Math.log2(w / Math.max(1e-9, east - west) / 512), Math.log2(h / Math.max(1e-9, south - north) / 512), 15.5);
    return { c: middle, zoom, bearing: 0, pitch: 0, top: PAD_TOP, bottom };
  }
  const startView = overview(PANEL.intro);
  const endView = overview(PANEL.outro);

  // So nah, dass die Spitze der Route gut 1/5 der Bildbreite je Sekunde zurücklegt
  const metersPerPoint = total / moveSeconds / (Math.min(W, H) * 0.22);
  const latitude = unmerc(middle)[1];
  const followZoom = clamp(Math.log2((40_075_017 * Math.cos((latitude * Math.PI) / 180)) / 512 / metersPerPoint), Math.min(startView.zoom + 0.7, 16), 16);

  // Ruhige Kamerafahrt: Weg stark geglättet, damit Kehren die Karte nicht hin und her reißen
  const SAMPLES = 600;
  const raw = Array.from({ length: SAMPLES + 1 }, (_, i) => posAt((total * i) / SAMPLES));
  const sigma = Math.max(1, ((metersPerPoint * Math.min(W, H) * 0.3) / total) * SAMPLES);
  const reach = Math.ceil(sigma * 2.5);
  const path: XY[] = raw.map((_, i) => {
    let x = 0, y = 0, sum = 0;
    for (let k = -reach; k <= reach; k++) {
      const w = Math.exp(-(k * k) / (2 * sigma * sigma));
      const p = raw[clamp(i + k, 0, SAMPLES)];
      x += p[0] * w;
      y += p[1] * w;
      sum += w;
    }
    return [x / sum, y / sum];
  });

  function followView(t: number, d: number): View {
    const f = (d / total) * SAMPLES;
    const i = Math.min(SAMPLES - 1, Math.floor(f));
    const u = clamp((t - moveStart) / (tEnd - moveStart));
    return {
      c: [lerp(path[i][0], path[i + 1][0], f - i), lerp(path[i][1], path[i + 1][1], f - i)],
      zoom: followZoom, bearing: lerp(-14, 22, u), pitch: 45, top: PAD_TOP, bottom: padFor(PANEL.live),
    };
  }
  /** Zwischen zwei Ansichten so überblenden, dass das Ziel geradlinig ins Bild kommt */
  function between(a: View, b: View, x: number): View {
    const u = smooth(x);
    const zoom = lerp(a.zoom, b.zoom, u);
    const k = Math.abs(a.zoom - b.zoom) < 0.05 ? 1 - u : (2 ** -zoom - 2 ** -b.zoom) / (2 ** -a.zoom - 2 ** -b.zoom);
    return {
      c: [b.c[0] + (a.c[0] - b.c[0]) * k, b.c[1] + (a.c[1] - b.c[1]) * k],
      zoom, bearing: lerp(a.bearing, b.bearing, u), pitch: lerp(a.pitch, b.pitch, u), top: lerp(a.top, b.top, u), bottom: lerp(a.bottom, b.bottom, u),
    };
  }
  function viewAt(t: number, d: number): View {
    if (t < INTRO) return between(startView, followView(t, d), (t - 1.7) / (INTRO - 1.7));
    if (t > outroAt) return between(followView(t, d), endView, (t - outroAt) / 1.8);
    return followView(t, d);
  }

  /**
   * Punkt der Karte im Bild. Rechnet wie MapLibre (Blickwinkel 36,87°), damit Linie und Karte im selben Bild
   * zusammenpassen. Über eine Kartenebene käme die Linie erst ein paar Bilder später an. depth < 0,1 = hinter der Kamera.
   */
  function projector(v: View) {
    const size = 512 * 2 ** v.zoom;
    const b = (v.bearing * Math.PI) / 180;
    const p = (v.pitch * Math.PI) / 180;
    const sinB = Math.sin(b), cosB = Math.cos(b), sinP = Math.sin(p), cosP = Math.cos(p);
    const dist = 1.5 * H;
    const oy = H / 2 + (v.top - v.bottom) / 2;
    return ([x, y]: XY): { x: number; y: number; depth: number } => {
      const dx = (x - v.c[0]) * size;
      const dy = (y - v.c[1]) * size;
      const right = dx * cosB + dy * sinB;
      const ahead = dx * sinB - dy * cosB;
      const depth = 1 + (ahead * sinP) / dist;
      return { x: W / 2 + right / depth, y: oy - (ahead * cosP) / depth, depth };
    };
  }

  /* ---------- Karte und Bild ---------- */

  const mapBox = document.createElement('div');
  mapBox.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px;opacity:0;pointer-events:none`;
  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  canvas.style.cssText = 'position:absolute;inset:0;margin:auto;width:100%;height:100%;object-fit:contain';
  box.append(mapBox, canvas);
  const g = canvas.getContext('2d', { alpha: false })!;

  const map = new maplibregl.Map({
    container: mapBox,
    style: data.mapStyle as string,
    center: unmerc(startView.c),
    zoom: startView.zoom,
    interactive: false,
    attributionControl: false,
    pixelRatio: SCALE,
    fadeDuration: 0,
    maxPitch: 60,
  });
  let missing = 0;
  let lastError = '';
  map.on('error', (e) => {
    missing++;
    lastError = e.error?.message ?? '';
  });

  let time = 0;
  let destroyed = false;
  const place = (t: number) => {
    time = t;
    const v = viewAt(t, stepAt(t).d);
    map.jumpTo({ center: unmerc(v.c), zoom: v.zoom, bearing: v.bearing, pitch: v.pitch, padding: { top: v.top, bottom: v.bottom, left: 0, right: 0 } });
  };
  // Das Kartenbild steht nur direkt nach dem Zeichnen zur Verfügung
  map.on('render', () => {
    if (destroyed) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(map.getCanvas(), 0, 0, canvas.width, canvas.height);
    g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    paint(time);
  });

  /* ---------- Zeichnen ---------- */

  const font = (size: number, weight = 700) => {
    g.font = `${weight} ${size}px ${FONT}`;
  };
  function round(x: number, y: number, w: number, h: number, r: number) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  /** Text, der bei Bedarf kleiner wird statt über den Rand zu laufen */
  function fit(text: string, x: number, y: number, max: number, size: number, weight = 700) {
    font(size, weight);
    const w = g.measureText(text).width;
    if (w > max) font((size * max) / w, weight);
    g.fillText(text, x, y);
  }
  /** Umbruch nur zwischen Wörtern, höchstens zwei Zeilen */
  function lines(text: string, max: number, size: number): string[] {
    font(size, 800);
    const out = [''];
    for (const word of text.split(/\s+/)) {
      const next = out[out.length - 1] ? `${out[out.length - 1]} ${word}` : word;
      if (g.measureText(next).width <= max || !out[out.length - 1] || out.length === 2) out[out.length - 1] = next;
      else out.push(word);
    }
    return out;
  }

  const eles = track.map((p) => p.ele).filter((e): e is number => e != null);
  const hasEle = eles.length > 1;
  const low = hasEle ? Math.min(...eles) : 0;
  // flache Touren nicht zu Bergen aufblasen
  const span = hasEle ? Math.max(60, Math.max(...eles) - low) : 1;
  /** Höhenprofil in 0…1, y nach oben */
  const profile = track.filter((p) => p.ele != null).map((p): XY => [p.d / total, (p.ele! - low) / span]);

  function drawProfile(x: number, y: number, w: number, h: number, part: number) {
    if (!hasEle) {
      // ohne Höhen nur ein Balken für den Fortschritt
      g.fillStyle = 'rgba(255,255,255,0.25)';
      round(x, y + h / 2 - 3, w, 6, 3);
      g.fill();
      g.fillStyle = colors.track;
      round(x, y + h / 2 - 3, Math.max(6, w * part), 6, 3);
      g.fill();
      return;
    }
    const py = (v: number) => y + h - 4 - v * (h - 12);
    const shape = new Path2D();
    shape.moveTo(x, y + h);
    for (const [a, b] of profile) shape.lineTo(x + a * w, py(b));
    shape.lineTo(x + w, y + h);
    shape.closePath();
    g.fillStyle = 'rgba(255,255,255,0.2)';
    g.fill(shape);
    if (part <= 0) return;
    g.save();
    g.beginPath();
    g.rect(x, y - 4, w * part, h + 8);
    g.clip();
    g.fillStyle = colors.elevation;
    g.fill(shape);
    g.restore();
    if (part >= 1) return;
    const i = profile.findIndex((p) => p[0] >= part);
    const [a, b] = [profile[Math.max(0, i - 1)], profile[i < 0 ? profile.length - 1 : i]];
    const v = b[0] > a[0] ? lerp(a[1], b[1], clamp((part - a[0]) / (b[0] - a[0]))) : b[1];
    g.fillStyle = TEXT;
    g.fillRect(x + w * part - 1, py(v), 2, y + h - py(v));
    g.beginPath();
    g.arc(x + w * part, py(v), 5.5, 0, 7);
    g.fill();
  }

  function values(items: { label: string; value: string }[], x: number, y: number, w: number, size: number) {
    const col = w / items.length;
    items.forEach((s, i) => {
      g.fillStyle = TEXT;
      fit(s.value, x + i * col, y, col - 10, size, 700);
      g.fillStyle = MUTED;
      fit(s.label, x + i * col, y + size * 0.78, col - 10, 14, 500);
    });
  }

  function heading(x: number, y: number, w: number) {
    let size = 28;
    let rows = lines(data.title, w, size);
    // lange Namen: beide Zeilen gleich groß und so klein, dass sie hineinpassen
    while (size > 13 && (rows.length > 1 ? size > 22 || rows.some((r) => g.measureText(r).width > w) : g.measureText(rows[0]).width > w)) {
      size--;
      rows = lines(data.title, w, size);
    }
    g.fillStyle = TEXT;
    rows.forEach((r, i) => fit(r, x, y + size * 0.85 + i * (size + 3), w, size, 800));
    const below = y + rows.length * (size + 3);
    g.fillStyle = MUTED;
    fit(data.sub, x, below + 16, w, 15, 500);
  }

  function drawPanel(t: number, d: number) {
    const live = smooth((t - 2.15) / 0.6) * (1 - smooth((t - outroAt) / 0.7));
    const outro = smooth((t - outroAt - 0.5) / 0.7);
    const intro = 1 - smooth((t - 1.9) / 0.6);
    const into = smooth((t - 2.1) / 0.9);
    const h = t < outroAt ? lerp(PANEL.intro, PANEL.live, into) : lerp(PANEL.live, PANEL.outro, smooth((t - outroAt) / 1));
    const x = 20;
    const w = W - 40;
    const y = H - BOTTOM - h;
    const ix = x + 24;
    const iw = w - 48;
    g.fillStyle = 'rgba(27,26,22,0.84)';
    round(x, y, w, h, 26);
    g.fill();
    g.save();
    g.clip();
    if (intro > 0) {
      g.globalAlpha = intro;
      heading(ix, y + 22, iw);
      g.fillStyle = TEXT;
      fit(`${data.stats[0].value}  ·  ${data.stats[1].value}  ·  ${data.stats[2].value} ${data.stats[2].label}`, ix, y + PANEL.intro - 20, iw, 18, 600);
    }
    if (live > 0) {
      g.globalAlpha = live;
      const text = track[indexAt(d)].text;
      const items = [{ label: 'Distanz', value: text[0] }, ...(hasEle ? [{ label: 'Höhe', value: text[1] }] : []), { label: 'Zeit', value: text[2] }];
      if (data.wide) {
        values(items, ix, y + 62, 380, 27);
        drawProfile(ix + 400, y + 20, iw - 400, PANEL.live - 40, d / total);
      } else {
        values(items, ix, y + 44, iw, 28);
        drawProfile(ix, y + 82, iw, PANEL.live - 100, d / total);
      }
    }
    if (outro > 0) {
      g.globalAlpha = outro;
      g.fillStyle = MUTED;
      font(15, 700);
      g.textAlign = 'right';
      g.fillText('🐝 Summit', ix + iw, y + 38);
      g.textAlign = 'left';
      heading(ix, y + 22, iw - 100);
      if (data.wide) {
        values(data.stats, ix, y + 128, 460, 22);
        drawProfile(ix + 490, y + 92, iw - 490, 62, 1);
      } else {
        values(data.stats, ix, y + 136, iw, 23);
        drawProfile(ix, y + 172, iw, 76, 1);
      }
    }
    g.restore();
  }

  function drawRoute(at: (p: XY) => { x: number; y: number; depth: number }, d: number) {
    const last = indexAt(d);
    const tip = posAt(d);
    const strokePart = (from: number, to: number, first: XY | null, end: XY | null) => {
      g.beginPath();
      let open = false;
      const add = (p: XY) => {
        const q = at(p);
        if (q.depth < 0.15) open = false;
        else if (open) g.lineTo(q.x, q.y);
        else {
          g.moveTo(q.x, q.y);
          open = true;
        }
      };
      if (first) add(first);
      for (let i = from; i <= to; i++) {
        if (track[i].gap) open = false;
        add(pts[i]);
      }
      if (end) add(end);
    };
    const line = (width: number, color: string) => {
      g.lineWidth = width;
      g.strokeStyle = color;
      g.stroke();
    };
    g.lineJoin = g.lineCap = 'round';
    if (last < n - 1) {
      strokePart(last + 1, n - 1, track[last + 1].gap ? null : tip, null);
      line(6, 'rgba(255,255,255,0.55)');
      line(3, 'rgba(47,111,222,0.55)');
    }
    if (d > 0) {
      strokePart(0, last, null, last < n - 1 ? tip : null);
      line(9, '#FFFFFF');
      line(5.5, colors.track);
    }
    const dot = (p: XY, r: number, fill: string, alpha = 1) => {
      const q = at(p);
      if (q.depth < 0.15 || alpha <= 0) return;
      g.globalAlpha = alpha;
      g.beginPath();
      g.arc(q.x, q.y, r + 3, 0, 7);
      g.fillStyle = '#FFFFFF';
      g.fill();
      g.beginPath();
      g.arc(q.x, q.y, r, 0, 7);
      g.fillStyle = fill;
      g.fill();
      g.globalAlpha = 1;
    };
    dot(pts[n - 1], 6, colors.end);
    dot(pts[0], 6, colors.start);
    return () => dot(tip, 8, colors.track);
  }

  function drawPins(at: (p: XY) => { x: number; y: number; depth: number }, t: number, d: number, photo: number | null) {
    // Fotos, die schon gezeigt wurden, bleiben klein auf der Karte
    photos.forEach((p, i) => {
      if (p.d > d || (photo != null && i >= photo)) return;
      const step = steps.find((s) => s.photo === i)!;
      const a = smooth((t - step.t1) / 0.3);
      const q = at(posAt(p.d));
      if (a <= 0 || q.depth < 0.15) return;
      g.globalAlpha = a;
      thumb(images.get(p.id)!, q.x, q.y - 30, 38);
      g.globalAlpha = 1;
    });
    for (const p of data.peaks) {
      const a = smooth((d - p.d + total * 0.01) / (total * 0.012));
      const q = at(merc(p.lon, p.lat));
      if (a <= 0 || q.depth < 0.15) continue;
      g.globalAlpha = a;
      const label = p.ele ? `${p.name} · ${p.ele}` : p.name;
      font(14, 700);
      const w = g.measureText(label).width + 20;
      const x = clamp(q.x - w / 2, 8, W - w - 8);
      g.fillStyle = 'rgba(27,26,22,0.84)';
      round(x, q.y - 46, w, 26, 13);
      g.fill();
      g.fillStyle = TEXT;
      g.fillText(label, x + 10, q.y - 28);
      g.beginPath();
      g.arc(q.x, q.y, 13, 0, 7);
      g.fillStyle = PEAK;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = '#FFFFFF';
      g.stroke();
      g.beginPath();
      g.moveTo(q.x - 7, q.y + 5);
      g.lineTo(q.x - 1, q.y - 6);
      g.lineTo(q.x + 2, q.y - 1);
      g.lineTo(q.x + 4, q.y - 3);
      g.lineTo(q.x + 7, q.y + 5);
      g.closePath();
      g.fillStyle = '#FFFFFF';
      g.fill();
      g.globalAlpha = 1;
    }
  }

  /** quadratisches Vorschaubild mit weißem Rand, x/y = Mitte */
  function thumb(img: HTMLCanvasElement, x: number, y: number, s: number) {
    const side = Math.min(img.width, img.height);
    g.fillStyle = '#FFFFFF';
    round(x - s / 2 - 2.5, y - s / 2 - 2.5, s + 5, s + 5, 9);
    g.fill();
    g.save();
    round(x - s / 2, y - s / 2, s, s, 7);
    g.clip();
    g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, x - s / 2, y - s / 2, s, s);
    g.restore();
  }

  function drawPhoto(from: { x: number; y: number }, i: number, u: number) {
    const img = images.get(photos[i].id)!;
    const s = u * PHOTO_SECONDS;
    const k = smooth(s / 0.4) * (1 - smooth((s - PHOTO_SECONDS + 0.35) / 0.35));
    if (k <= 0) return;
    const room = H - padFor(PANEL.live) - 60;
    const f = Math.min((W * 0.84) / img.width, (room * 0.92) / img.height);
    const w = img.width * f * lerp(0.1, 1, k);
    const h = img.height * f * lerp(0.1, 1, k);
    const x = lerp(from.x, W / 2, k) - w / 2;
    const y = lerp(from.y - 30, 30 + room / 2, k) - h / 2;
    g.fillStyle = `rgba(0,0,0,${0.3 * k})`;
    g.fillRect(0, 0, W, H);
    const edge = 6 * k;
    g.fillStyle = '#FFFFFF';
    round(x - edge, y - edge, w + 2 * edge, h + 2 * edge, 16 * k + 2);
    g.fill();
    g.save();
    round(x, y, w, h, 11 * k + 1);
    g.clip();
    // ganz langsam hineinzoomen, damit das Bild nicht steht
    const z = 1 + 0.05 * u;
    g.drawImage(img, x - (w * (z - 1)) / 2, y - (h * (z - 1)) / 2, w * z, h * z);
    g.restore();
  }

  function paint(t: number) {
    const { d, photo, u } = stepAt(t);
    const at = projector(viewAt(t, d));
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.globalAlpha = 1;
    const tip = drawRoute(at, d);
    drawPins(at, t, d, photo);
    tip();
    if (photo != null) drawPhoto(at(posAt(d)), photo, u);
    drawPanel(t, d);
    // Quellenangabe ist Pflicht (OpenStreetMap, Esri)
    font(12, 600);
    const w = Math.min(W - 40, g.measureText(data.attribution).width) + 16;
    g.fillStyle = 'rgba(27,26,22,0.6)';
    round((W - w) / 2, H - 27, w, 20, 10);
    g.fill();
    g.fillStyle = '#FFFFFF';
    g.textAlign = 'center';
    fit(data.attribution, W / 2, H - 13, W - 40, 12, 600);
  }

  /* ---------- Vorschau ---------- */

  let playing = false;
  let exporting = false;
  let cancelled = false;
  let frame = 0;
  let before = 0;

  function setPlaying(on: boolean) {
    if (playing === on) return;
    playing = on;
    emit({ type: 'laeuft', on });
    cancelAnimationFrame(frame);
    before = 0;
    if (on) frame = requestAnimationFrame(tick);
  }
  function tick(now: number) {
    if (!playing || destroyed) return;
    frame = requestAnimationFrame(tick);
    if (before && now - before < 30) return;
    const dt = before ? Math.min(0.1, (now - before) / 1000) : 0;
    before = now;
    if (time + dt >= seconds) {
      place(seconds);
      setPlaying(false);
      return;
    }
    place(time + dt);
  }
  function play() {
    if (exporting) return;
    if (time >= seconds - 0.05) place(0);
    setPlaying(true);
  }

  const styleReady = new Promise<void>((resolve, reject) => {
    const late = setTimeout(() => reject(new Error('Die Karte konnte nicht geladen werden. Besteht eine Internetverbindung?')), 20_000);
    map.once('style.load', () => {
      clearTimeout(late);
      for (const l of map.getStyle().layers) if (l.type === 'raster') map.setPaintProperty(l.id, 'raster-fade-duration', 0);
      place(0);
      resolve();
    });
  });
  styleReady.then(
    () => {
      if (destroyed) return;
      emit({ type: 'bereit', seconds });
      if (!exporting) setPlaying(true);
    },
    (e: Error) => !destroyed && emit({ type: 'fehler', text: e.message }),
  );

  /* ---------- Film erstellen ---------- */

  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  /** kurz Luft holen, ohne dass der Browser im Hintergrund bremst (das täte er bei setTimeout) */
  const breathe = () => new Promise<void>((r) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      r();
    };
    ch.port2.postMessage(0);
  });

  async function findCodec() {
    if (typeof VideoEncoder === 'undefined') return null;
    // H.264 spielt überall. VP9 nur als Notlösung für Browser ohne H.264
    const bitrate = Math.round(Math.min(8_000_000, (MAX_BYTES * 8) / seconds));
    const list = [['avc1.640028', 'avc'], ['avc1.4d0028', 'avc'], ['avc1.42e028', 'avc'], ['vp09.00.40.08', 'vp9']] as const;
    for (const [codec, kind] of list) {
      const config: VideoEncoderConfig = { codec, width: canvas.width, height: canvas.height, bitrate, framerate: FPS, ...(kind === 'avc' ? { avc: { format: 'avc' as const } } : {}) };
      try {
        if ((await VideoEncoder.isConfigSupported(config)).supported) return { config, kind };
      } catch {
        // nächstes Format
      }
    }
    return null;
  }

  async function render(): Promise<ArrayBuffer | null> {
    exporting = true;
    cancelled = false;
    setPlaying(false);
    let encoder: VideoEncoder | null = null;
    try {
      const found = await findCodec();
      if (!found) throw new Error('Dieses Gerät kann keine Videos erstellen. Am iPhone ist mindestens iOS 16.4 nötig, am PC ein aktueller Chrome oder Edge.');
      await styleReady;
      missing = 0;
      const muxer = new Mp4Muxer.Muxer({
        target: new Mp4Muxer.ArrayBufferTarget(),
        video: { codec: found.kind, width: canvas.width, height: canvas.height, frameRate: FPS },
        fastStart: 'in-memory',
      });
      let broken: Error | null = null;
      encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => (broken = e) });
      encoder.configure(found.config);
      const count = Math.round(seconds * FPS);
      for (let i = 0; i < count; i++) {
        place(i / FPS);
        map.redraw();
        const from = Date.now();
        while (!map.loaded() || !map.areTilesLoaded()) {
          if (cancelled || destroyed) break;
          if (Date.now() - from > 30_000) throw new Error(`Die Karte lädt nicht weiter. Prüfe die Internetverbindung.${lastError ? `\n${lastError}` : ''}`);
          await sleep(15);
          map.redraw();
        }
        if (cancelled || destroyed) {
          emit({ type: 'abgebrochen' });
          return null;
        }
        if (broken) throw broken;
        const image = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
        encoder.encode(image, { keyFrame: i % (FPS * 2) === 0 });
        image.close();
        if (i % 6 === 0) emit({ type: 'fortschritt', part: i / count });
        do await breathe(); while (encoder.encodeQueueSize > 4 && !broken);
      }
      await encoder.flush();
      if (broken) throw broken;
      muxer.finalize();
      emit({ type: 'fertig', codec: found.kind, missing });
      return muxer.target.buffer;
    } catch (e) {
      if (!destroyed) emit({ type: 'fehler', text: e instanceof Error ? e.message : String(e) });
      return null;
    } finally {
      if (encoder && encoder.state !== 'closed') encoder.close();
      exporting = false;
    }
  }

  return {
    seconds,
    play,
    pause: () => setPlaying(false),
    toggle: () => (playing ? setPlaying(false) : play()),
    /** Vorschau an eine Stelle setzen */
    seek: (t: number) => {
      if (exporting) return;
      setPlaying(false);
      place(t);
    },
    render,
    cancel: () => {
      cancelled = true;
    },
    destroy: () => {
      destroyed = true;
      cancelAnimationFrame(frame);
      map.remove();
      mapBox.remove();
      canvas.remove();
    },
    /** nur für Prüfungen */
    test: { map, canvas, viewAt, stepAt, projector, merc, place },
  };
}

export type Film = ReturnType<typeof createFilm>;

/** Bild laden und auf höchstens 1400 Punkte verkleinern */
export async function loadPhoto(url: string): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const f = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * f);
  c.height = Math.round(img.naturalHeight * f);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
