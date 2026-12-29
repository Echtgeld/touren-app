import { Camera, type CameraProps, type CameraRef } from '@maplibre/maplibre-react-native';
import { useEffect, useImperativeHandle, useRef } from 'react';

/**
 * Kamera, die sich den Randabstand der letzten Bewegung merkt.
 * MapLibre setzt ihn sonst beim Drehen und Zoomen auf 0 zurück. Eine Tour, die mittig über dem
 * schwebenden Fenster stand, rutscht dann z. B. beim Antippen des Kompasses in die Bildschirmmitte.
 */
export function MapCamera({ ref, ...props }: CameraProps) {
  const inner = useRef<CameraRef>(null);
  const padding = useRef(props.initialViewState?.padding);

  // Folgt die Karte dem Standort, gilt der alte Abstand nicht mehr
  useEffect(() => {
    if (props.trackUserLocation) padding.current = undefined;
  }, [props.trackUserLocation]);

  useImperativeHandle(ref, (): CameraRef => ({
    jumpTo: (o) => {
      padding.current = o.padding;
      inner.current?.jumpTo(o);
    },
    easeTo: (o) => {
      padding.current = o.padding;
      inner.current?.easeTo(o);
    },
    flyTo: (o) => {
      padding.current = o.padding;
      inner.current?.flyTo(o);
    },
    fitBounds: (b, o) => {
      padding.current = o?.padding;
      inner.current?.fitBounds(b, o);
    },
    zoomTo: (zoom, o) => inner.current?.zoomTo(zoom, { padding: padding.current, ...o }),
    setStop: async (stop) => {
      if ('center' in stop || 'bounds' in stop) padding.current = stop.padding;
      await inner.current?.setStop({ padding: padding.current, ...stop });
    },
  }), []);

  return <Camera ref={inner} {...props} />;
}
