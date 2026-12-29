import type * as GL from 'maplibre-gl';
import * as Location from 'expo-location';
import { Children, createContext, isValidElement, type ReactNode, type Ref, useContext, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { useColors, useDark } from '@/theme/colors';

import { register } from './fileSystem';

/**
 * Ersatz für @maplibre/maplibre-react-native im Browser, gebaut auf MapLibre GL JS.
 * Enthält nur, was die App benutzt, mit denselben Namen und Eigenschaften.
 */

declare const maplibregl: typeof GL;

export type StyleSpecification = GL.StyleSpecification;
type LngLat = [number, number];
type Bounds = [number, number, number, number];
type Padding = { top: number; bottom: number; left: number; right: number };

/* ---------- Quellen und Ebenen ---------- */

const Dict = globalThis.Map; // „Map“ heißt hier die Karte

type SourceDef = { data: GeoJSON.GeoJSON; cluster?: boolean; clusterRadius?: number; clusterMaxZoom?: number };
type LayerDef = { source: string; type: 'line' | 'circle' | 'symbol' | 'fill'; paint: Record<string, unknown>; layout: Record<string, unknown> };

/**
 * Hält Quellen und Ebenen der App auf dem Stand der Seite.
 * Nach einem Wechsel des Kartentyps ist alles weg und wird hier neu angelegt.
 */
class MapState {
  sources = new Dict<string, SourceDef>();
  layers = new Dict<string, LayerDef>();
  private shown = new Dict<string, SourceDef>();
  private shownLayers = new Dict<string, LayerDef>();
  private queued = false;
  ready = false;

  constructor(readonly map: GL.Map, private order: () => string[]) {
    map.on('style.load', () => {
      this.shown.clear();
      this.shownLayers.clear();
      this.ready = true;
      this.sync();
    });
  }

  schedule() {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      this.sync();
    });
  }

  private sync() {
    const { map } = this;
    if (!this.ready) return;
    for (const id of [...this.shownLayers.keys()]) {
      if (this.layers.has(id)) continue;
      if (map.getLayer(id)) map.removeLayer(id);
      this.shownLayers.delete(id);
    }
    for (const id of [...this.shown.keys()]) {
      if (this.sources.has(id)) continue;
      if (map.getSource(id)) map.removeSource(id);
      this.shown.delete(id);
    }
    for (const [id, def] of this.sources) {
      const old = this.shown.get(id);
      if (!old) map.addSource(id, { type: 'geojson', ...def } as GL.SourceSpecification);
      else if (old.data !== def.data) (map.getSource(id) as GL.GeoJSONSource).setData(def.data);
      this.shown.set(id, def);
    }
    let added = false;
    for (const id of this.order()) {
      const def = this.layers.get(id);
      if (!def || !this.sources.has(def.source)) continue;
      const old = this.shownLayers.get(id);
      if (!old) {
        map.addLayer({ id, ...def } as GL.LayerSpecification);
        added = true;
      } else {
        for (const [k, v] of Object.entries(def.paint)) if (JSON.stringify(old.paint[k]) !== JSON.stringify(v)) map.setPaintProperty(id, k as never, v as never);
        for (const [k, v] of Object.entries(def.layout)) if (JSON.stringify(old.layout[k]) !== JSON.stringify(v)) map.setLayoutProperty(id, k as never, v as never);
      }
      this.shownLayers.set(id, def);
    }
    // Reihenfolge wie auf der Seite: später genannte Ebenen liegen oben
    if (added) for (const id of this.order()) if (this.shownLayers.has(id)) map.moveLayer(id);
  }
}

const Ctx = createContext<MapState | null>(null);
const SourceCtx = createContext('');

/** Abstände so verkleinern, dass sie in ein kleines Kartenfenster passen (sonst bewegt sich die Karte nicht) */
function fitPadding(map: GL.Map, p?: Partial<Padding>): Padding {
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  const full = { top: 0, bottom: 0, left: 0, right: 0, ...p };
  const fx = Math.min(1, (w * 0.7) / Math.max(1, full.left + full.right));
  const fy = Math.min(1, (h * 0.7) / Math.max(1, full.top + full.bottom));
  return { top: full.top * fy, bottom: full.bottom * fy, left: full.left * fx, right: full.right * fx };
}

// Maßstab steht dann auf 50 m, wie MIN_METERS_PER_POINT in mapFit.ts
const MAX_FIT_ZOOM = 16.4;

/* ---------- Karte ---------- */

type ViewEvent = { nativeEvent: { center: LngLat; zoom: number; bearing: number; bounds: Bounds; userInteraction: boolean } };
type PressEvent = { nativeEvent: { lngLat: LngLat; point: [number, number] } };

export type MapRef = {
  queryRenderedFeatures: (box: [[number, number], [number, number]], o?: { layers?: string[] }) => Promise<GeoJSON.Feature[]>;
  createStaticMapImage: (o?: object) => Promise<string>;
  getBounds: () => Promise<Bounds>;
  getZoom: () => Promise<number>;
};

type Corner = { left?: number; bottom?: number; right?: number };
export type MapProps = {
  ref?: Ref<MapRef>;
  style?: ViewStyle | ViewStyle[];
  mapStyle: string | StyleSpecification;
  attributionPosition?: Corner;
  onPress?: (e: PressEvent) => void;
  onLongPress?: (e: PressEvent) => void;
  onRegionDidChange?: (e: ViewEvent) => void;
  onRegionWillChange?: (e: ViewEvent) => void;
  onRegionIsChanging?: (e: ViewEvent) => void;
  children?: ReactNode;
  logo?: boolean;
  compass?: boolean;
  attribution?: boolean;
};

type CameraProps = {
  ref?: Ref<CameraRef>;
  initialViewState?: { bounds?: Bounds; padding?: Partial<Padding>; center?: LngLat; zoom?: number };
  trackUserLocation?: string;
};

/** Startansicht steht im Kind <MapCamera>, die Karte braucht sie aber schon beim Anlegen */
function startView(children: ReactNode): CameraProps['initialViewState'] {
  let found: CameraProps['initialViewState'];
  Children.forEach(children, (ch) => {
    if (isValidElement<CameraProps>(ch) && 'initialViewState' in ch.props) found = ch.props.initialViewState;
  });
  return found;
}

/** Kartenbild zum Teilen: im Querformat der Teilen-Karte und mit der ganzen Tour, egal wie groß die Karte am Bildschirm ist */
async function cardImage(map: GL.Map, box: HTMLElement, bounds?: Bounds): Promise<Blob> {
  if (!bounds) return toBlob(map);
  const view = { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing() };
  Object.assign(box.style, { inset: 'auto', left: '0', top: '0', width: '585px', height: '420px' });
  try {
    map.resize();
    map.fitBounds(bounds, { padding: 45, duration: 0, bearing: 0, maxZoom: MAX_FIT_ZOOM });
    await Promise.race([map.once('idle'), new Promise((r) => setTimeout(r, 6000))]);
    return await toBlob(map);
  } finally {
    Object.assign(box.style, { inset: '0', width: '', height: '' });
    map.resize();
    map.jumpTo(view);
  }
}

function toBlob(map: GL.Map): Promise<Blob> {
  return new Promise((resolve, reject) => {
    // Das Bild steht nur direkt nach dem Zeichnen zur Verfügung
    map.once('render', () => map.getCanvas().toBlob((b) => (b ? resolve(b) : reject(new Error('Kein Kartenbild'))), 'image/png'));
    map.triggerRepaint();
  });
}

export function Map({ ref, style, mapStyle, attribution, attributionPosition, children, ...props }: MapProps) {
  const c = useColors();
  const dark = useDark();
  const box = useRef<HTMLDivElement>(null);
  const order = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<MapState | null>(null);
  const cb = useRef(props);
  cb.current = props;
  useEffect(() => {
    const view = startView(children);
    const map = new maplibregl.Map({
      container: box.current!,
      style: mapStyle as string,
      center: view?.center ?? [10.45, 51.16],
      zoom: view?.zoom ?? 5,
      attributionControl: false,
      pitchWithRotate: false,
    });
    if (view?.bounds) map.fitBounds(view.bounds, { padding: fitPadding(map, view.padding), maxZoom: MAX_FIT_ZOOM, duration: 0 });
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    const s = new MapState(map, () => Array.from(order.current?.querySelectorAll<HTMLElement>('[data-ebene]') ?? []).map((e) => e.dataset.ebene!));

    // Quellenangabe: 5 Sekunden als Text, danach nur noch der i-Knopf wie auf dem iPhone (so erlaubt es OpenStreetMap)
    const fold = setTimeout(() => {
      const el = box.current?.querySelector('.maplibregl-ctrl-attrib');
      el?.classList.remove('maplibregl-compact-show');
      el?.setAttribute('open', '');
    }, 5000);

    const viewEvent = (e: { originalEvent?: unknown }): ViewEvent => {
      const c = map.getCenter();
      const b = map.getBounds();
      return { nativeEvent: { center: [c.lng, c.lat], zoom: map.getZoom(), bearing: map.getBearing(), bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], userInteraction: !!e.originalEvent } };
    };
    map.on('movestart', (e) => cb.current.onRegionWillChange?.(viewEvent(e)));
    map.on('move', (e) => cb.current.onRegionIsChanging?.(viewEvent(e)));
    map.on('moveend', (e) => cb.current.onRegionDidChange?.(viewEvent(e)));
    map.once('load', (e) => cb.current.onRegionDidChange?.(viewEvent(e)));

    // Tippen und langes Drücken; Rechtsklick zählt am PC auch als langes Drücken
    const press = (e: GL.MapMouseEvent | GL.MapTouchEvent): PressEvent => ({ nativeEvent: { lngLat: [e.lngLat.lng, e.lngLat.lat], point: [e.point.x, e.point.y] } });
    let hold: ReturnType<typeof setTimeout> | null = null;
    let held = false;
    const cancel = () => {
      if (hold) clearTimeout(hold);
      hold = null;
    };
    const down = (e: GL.MapMouseEvent | GL.MapTouchEvent) => {
      cancel();
      held = false;
      if ('button' in e.originalEvent && e.originalEvent.button !== 0) return;
      const ev = press(e);
      hold = setTimeout(() => {
        held = true;
        cb.current.onLongPress?.(ev);
      }, 550);
    };
    map.on('mousedown', down);
    map.on('touchstart', down);
    for (const n of ['mouseup', 'touchend', 'touchcancel', 'dragstart', 'zoomstart'] as const) map.on(n as 'mouseup', cancel);
    map.on('contextmenu', (e) => cb.current.onLongPress?.(press(e)));
    map.on('click', (e) => {
      if (!held) cb.current.onPress?.(press(e));
      held = false;
    });
    map.on('error', (e) => console.log('Karte', e.error?.message));

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(box.current!);
    setState(s);
    return () => {
      cancel();
      clearTimeout(fold);
      ro.disconnect();
      s.ready = false;
      // erst die Kinder abmelden lassen
      setTimeout(() => map.remove(), 0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const firstStyle = useRef(mapStyle);
  useEffect(() => {
    if (!state || firstStyle.current === mapStyle) return;
    firstStyle.current = mapStyle;
    state.ready = false;
    state.map.setStyle(mapStyle as string, { diff: false });
  }, [state, mapStyle]);

  useEffect(() => {
    const el = box.current!.querySelector<HTMLElement>('.maplibregl-ctrl-bottom-left');
    if (el) Object.assign(el.style, { bottom: `${attributionPosition?.bottom ?? 0}px`, left: `${attributionPosition?.left ?? 0}px`, right: `${attributionPosition?.right ?? 0}px`, display: attribution === false ? 'none' : '' });
    // i-Knopf wie die anderen Kartenknöpfe
    const info = el?.querySelector<HTMLElement>('.maplibregl-ctrl-attrib');
    if (info) Object.assign(info.style, { background: c.mapButton, color: c.text, margin: '0', fontSize: '11px', lineHeight: '20px' });
    const icon = info?.querySelector<HTMLElement>('.maplibregl-ctrl-attrib-button');
    if (icon) Object.assign(icon.style, { backgroundColor: 'transparent', filter: dark ? 'invert(1)' : 'none' });
  });

  useImperativeHandle(ref, () => ({
    queryRenderedFeatures: async (area, o) => {
      const layers = o?.layers?.filter((l) => state?.map.getLayer(l));
      return !state || (o?.layers && !layers?.length) ? [] : (state.map.queryRenderedFeatures(area, { layers }) as unknown as GeoJSON.Feature[]);
    },
    createStaticMapImage: async () => register(await cardImage(state!.map, box.current!, startView(children)?.bounds), 'karte.png'),
    getBounds: async () => {
      const b = state!.map.getBounds();
      return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    },
    getZoom: async () => state!.map.getZoom(),
  }), [state, children]);

  return (
    <View style={[{ overflow: 'hidden' }, StyleSheet.flatten(style)]}>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} />
      <div ref={order} style={{ display: 'none' }}>
        <Ctx.Provider value={state}>{state && children}</Ctx.Provider>
      </div>
    </View>
  );
}

/* ---------- Kamera ---------- */

export type CameraRef = {
  fitBounds: (b: Bounds, o?: { padding?: Partial<Padding>; duration?: number }) => void;
  flyTo: (o: { center: LngLat; zoom?: number; duration?: number }) => void;
  zoomTo: (zoom: number, o?: { duration?: number }) => void;
  setStop: (o: { bearing?: number; padding?: Partial<Padding>; duration?: number; easing?: string }) => void;
};

export function Camera({ ref }: CameraProps) {
  const state = useContext(Ctx);
  useImperativeHandle(ref, () => ({
    fitBounds: (b, o) => state?.map.fitBounds(b, { padding: fitPadding(state.map, o?.padding), duration: o?.duration ?? 0, maxZoom: MAX_FIT_ZOOM }),
    flyTo: ({ center, zoom, duration }) => state?.map.flyTo({ center, zoom, duration }),
    zoomTo: (zoom, o) => state?.map.zoomTo(zoom, { duration: o?.duration }),
    // Der Randabstand bleibt hier nie bestehen: Maus und Kompass drehen beide um die Bildschirmmitte
    setStop: ({ bearing, duration }) => state?.map.easeTo({ bearing, duration }),
  }), [state]);
  return null;
}

/* ---------- Daten auf der Karte ---------- */

export type GeoJSONSourceRef = { getClusterLeaves: (clusterId: number, limit: number, offset: number) => Promise<GeoJSON.Feature[]> };

export function GeoJSONSource({ ref, id, data, cluster, clusterRadius, clusterMaxZoom, children }: { ref?: Ref<GeoJSONSourceRef>; id: string; children?: ReactNode } & SourceDef) {
  const state = useContext(Ctx)!;
  useLayoutEffect(() => {
    state.sources.set(id, cluster ? { data, cluster, clusterRadius, clusterMaxZoom } : { data });
    state.schedule();
  }, [state, id, data, cluster, clusterRadius, clusterMaxZoom]);
  useLayoutEffect(() => () => {
    state.sources.delete(id);
    state.schedule();
  }, [state, id]);
  useImperativeHandle(ref, () => ({
    getClusterLeaves: (c, limit, offset) => (state.map.getSource(id) as GL.GeoJSONSource).getClusterLeaves(c, limit, offset),
  }), [state, id]);
  return <SourceCtx.Provider value={id}>{children}</SourceCtx.Provider>;
}

export function Layer({ id, type, paint = {}, layout = {} }: { id: string; type: LayerDef['type']; paint?: Record<string, unknown>; layout?: Record<string, unknown> }) {
  const state = useContext(Ctx)!;
  const source = useContext(SourceCtx);
  useLayoutEffect(() => {
    state.layers.set(id, { source, type, paint, layout });
    state.schedule();
  });
  useLayoutEffect(() => () => {
    state.layers.delete(id);
    state.schedule();
  }, [state, id]);
  return <i data-ebene={id} />;
}

export function Marker({ lngLat, anchor = 'center', onPress, children }: { id?: string; lngLat: LngLat; anchor?: GL.PositionAnchor; onPress?: () => void; children: ReactNode }) {
  const state = useContext(Ctx)!;
  const [el] = useState(() => document.createElement('div'));
  const marker = useRef<GL.Marker | null>(null);
  const press = useRef(onPress);
  press.current = onPress;
  useLayoutEffect(() => {
    const m = new maplibregl.Marker({ element: el, anchor }).setLngLat(lngLat).addTo(state.map);
    marker.current = m;
    const click = (e: Event) => {
      if (!press.current) return;
      e.stopPropagation(); // sonst bekommt auch die Karte den Klick
      press.current();
    };
    el.addEventListener('click', click);
    return () => {
      el.removeEventListener('click', click);
      m.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, el, anchor]);
  useLayoutEffect(() => {
    marker.current?.setLngLat(lngLat);
  }, [lngLat[0], lngLat[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  return createPortal(children, el);
}

/** Blauer Punkt am eigenen Standort, nur wenn der Browser ihn schon freigegeben hat */
export function UserLocation(_props: { heading?: boolean }) {
  const [at, setAt] = useState<LngLat | null>(null);
  const id = useId();
  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    let alive = true;
    (async () => {
      const perm = await Location.getForegroundPermissionsAsync();
      if (!alive || !perm.granted) return;
      sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced }, (l) => setAt([l.coords.longitude, l.coords.latitude]));
      if (!alive) sub.remove();
    })().catch(() => {});
    return () => {
      alive = false;
      sub?.remove();
    };
  }, []);
  return at ? (
    <Marker id={id} lngLat={at}>
      <div className="summit-kreis" />
    </Marker>
  ) : null;
}

/* ---------- Vorschaubilder ---------- */

let small: { map: GL.Map; style: unknown } | null = null;

/** Ein unsichtbares Kartenfenster erzeugt nacheinander alle Vorschaubilder (Reihenfolge regelt thumbs.ts). */
export const StaticMapImageManager = {
  async createImage(o: { center: number[]; zoom: number; mapStyle: string | StyleSpecification; width: number; height: number; output?: string; logo?: boolean }) {
    if (small && small.style !== o.mapStyle) {
      small.map.getContainer().remove();
      small.map.remove();
      small = null;
    }
    if (!small) {
      const el = document.createElement('div');
      el.style.cssText = `position:fixed;left:-5000px;top:0;width:${o.width}px;height:${o.height}px`;
      document.documentElement.appendChild(el);
      small = {
        style: o.mapStyle,
        map: new maplibregl.Map({ container: el, style: o.mapStyle, center: o.center as LngLat, zoom: o.zoom, interactive: false, attributionControl: false, pixelRatio: 2, fadeDuration: 0 }),
      };
    }
    const { map } = small;
    const el = map.getContainer();
    el.style.width = `${o.width}px`;
    el.style.height = `${o.height}px`;
    map.resize();
    map.jumpTo({ center: o.center as LngLat, zoom: o.zoom });
    await new Promise<void>((resolve, reject) => {
      const end = (fn: () => void) => () => {
        clearTimeout(t);
        map.off('idle', ok);
        fn();
      };
      const ok = end(() => (map.isStyleLoaded() && map.areTilesLoaded() ? resolve() : reject(new Error('Karte nicht geladen'))));
      const t = setTimeout(end(() => reject(new Error('Zeit abgelaufen'))), 12000);
      map.on('idle', ok);
      map.triggerRepaint();
    });
    return register(await toBlob(map), 'vorschau.png');
  },
};

/** Offline-Karten gibt es am PC nicht, die Knöpfe dafür sind ausgeblendet. */
export const OfflineManager = {
  setTileCountLimit(_n: number) {},
  createPack: async () => {
    throw new Error('Offline-Karten gibt es nur am iPhone.');
  },
};
