import * as Sharing from 'expo-sharing';
import type { RefObject } from 'react';
import { Image, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { RouteThumb } from '@/components/RouteThumb';
import type { Tour } from '@/lib/db';
import { dateLong, duration, km, kmh, meters } from '@/lib/format';

/** Bild einer Tour zum Teilen (z. B. per WhatsApp): Karte und wichtigste Werte */
export function ShareCard({ ref, tour, sportName, mapImage }: { ref: RefObject<View | null>; tour: Tour; sportName: string; mapImage: string | null }) {
  const values = [
    { label: 'Distanz', value: km(tour.distance) },
    { label: 'Bewegungszeit', value: duration(tour.moving_time) },
    { label: 'Aufstieg', value: meters(tour.ascent) },
    { label: 'Ø Tempo', value: kmh(tour.avg_speed) },
  ];
  return (
    <View ref={ref} collapsable={false} style={{ width: 360, backgroundColor: '#ffffff', borderRadius: 0 }}>
      <View style={{ width: 360, height: 260, backgroundColor: '#E8EFE6', alignItems: 'center', justifyContent: 'center' }}>
        {mapImage ? <Image source={{ uri: mapImage }} style={{ width: 360, height: 260 }} /> : <RouteThumb line={tour.line} size={220} />}
      </View>
      <View style={{ padding: 16, gap: 12 }}>
        <View>
          <Text style={{ fontSize: 20, fontWeight: '800', color: '#1B1F1C' }} numberOfLines={2}>{tour.name}</Text>
          <Text style={{ fontSize: 13, color: '#6B736D' }}>
            {sportName} · {dateLong(tour.started_at)}{tour.place ? ` · ${tour.place}` : ''}
          </Text>
        </View>
        <View style={{ flexDirection: 'row' }}>
          {values.map((v) => (
            <View key={v.label} style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, fontWeight: '800', color: '#1B1F1C' }}>{v.value}</Text>
              <Text style={{ fontSize: 11, color: '#6B736D' }}>{v.label}</Text>
            </View>
          ))}
        </View>
        <Text style={{ fontSize: 11, color: '#9AA39C', textAlign: 'right' }}>🐝 Touren</Text>
      </View>
    </View>
  );
}

export async function shareTourImage(ref: RefObject<View | null>) {
  if (!ref.current) return;
  const uri = await captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile' });
  await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Tour als Bild teilen' });
}
