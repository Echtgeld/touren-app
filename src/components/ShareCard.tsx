import * as Sharing from 'expo-sharing';
import { Mountain, Star } from 'lucide-react-native';
import type { RefObject } from 'react';
import { Image, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { SpeedLegendBlock } from '@/components/ChartLegend';
import { GradeLegend } from '@/components/GradeLegend';
import { WayBar } from '@/components/WayBar';
import type { WayMix } from '@/lib/routing';
import { ProfileChart } from '@/components/ProfileChart';
import { RouteThumb } from '@/components/RouteThumb';
import { Card, ValueGrid } from '@/components/ui';
import { Tiles } from '@/components/Tiles';
import type { Tour } from '@/lib/db';
import { tourPlace } from '@/lib/places';
import { dateLong, duration, km, kmh, meters, kmExact } from '@/lib/format';
import type { ProfilePoint, speedColors } from '@/lib/geo';
import { useColors } from '@/theme/colors';

const W = 390;

/**
 * Ganze Übersicht einer Tour als ein Bild (z. B. für WhatsApp), so wie sie in der App aussieht:
 * Karte, Name, Werte, Gipfel, Höhenprofil und Tempo.
 */
export function ShareCard({
  ref,
  tour,
  sportName,
  mapImage,
  peaks,
  profile,
  grades,
  speeds,
}: {
  ref: RefObject<View | null>;
  tour: Tour;
  sportName: string;
  mapImage: string | null;
  peaks: { id: number; name: string; ele: number | null }[];
  profile: ProfilePoint[];
  grades: (string | null)[];
  speeds: ReturnType<typeof speedColors>;
}) {
  const c = useColors();
  const hasEle = profile.some((p) => p.ele != null);
  let ways: WayMix | null = null;
  try {
    ways = tour.ways ? (JSON.parse(tour.ways) as WayMix) : null;
  } catch {
    ways = null;
  }
  const hasSpeed = profile.some((p) => p.speed != null);
  return (
    <View ref={ref} collapsable={false} style={{ width: W, backgroundColor: c.bg }}>
      <View style={{ width: W, height: 280, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
        {mapImage ? <Image source={{ uri: mapImage }} style={{ width: W, height: 280 }} /> : <RouteThumb line={tour.line} size={240} />}
      </View>
      <View style={{ padding: 14, gap: 12 }}>
        <View style={{ gap: 3 }}>
          {/* Langer Name wird umgebrochen, nicht abgeschnitten */}
          <Text style={{ fontSize: 22, fontWeight: '800', color: c.text }}>{tour.name}</Text>
          <Text style={{ fontSize: 13, color: c.muted }}>
            {sportName} · {dateLong(tour.started_at)}
            {tourPlace(tour) ? ` · ${tourPlace(tour)}` : ''}
          </Text>
          {tour.rating != null && tour.rating > 0 && (
            <View style={{ flexDirection: 'row', gap: 2, marginTop: 2 }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} size={16} color="#F08C00" fill={n <= tour.rating! ? '#F08C00' : 'transparent'} />
              ))}
            </View>
          )}
        </View>

        <Tiles
          items={[
            { label: 'Zeit', value: duration(tour.moving_time) },
            { label: 'Distanz', value: kmExact(tour.distance) },
            { label: 'Ø-Tempo', value: kmh(tour.avg_speed) },
            { label: 'Aufstieg', value: meters(tour.ascent) },
          ]}
        />

        {tour.notes ? (
          <Card>
            <Text style={{ fontSize: 15, color: c.text, lineHeight: 21 }}>{tour.notes}</Text>
          </Card>
        ) : null}

        {peaks.length > 0 && (
          <Card style={{ gap: 8 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }}>{peaks.length === 1 ? '1 Gipfel' : `${peaks.length} Gipfel`}</Text>
            {peaks.map((p) => (
              <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#8A5A2B', alignItems: 'center', justifyContent: 'center' }}>
                  <Mountain size={14} color="#fff" />
                </View>
                <Text style={{ flex: 1, fontSize: 15, color: c.text }}>{p.name}</Text>
                {p.ele != null && <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }}>{meters(p.ele)}</Text>}
              </View>
            ))}
          </Card>
        )}

        {hasEle && (
          <Card style={{ gap: 12 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }}>Höhenprofil</Text>
            <ProfileChart unit="m" color={c.elevation} height={130} data={profile.map((p) => ({ x: p.d, y: p.ele }))} bands={grades} />
            <GradeLegend />
            <ValueGrid
              columns={2}
              items={[
                { label: 'Aufstieg', value: meters(tour.ascent) },
                { label: 'Abstieg', value: meters(tour.descent) },
                { label: 'Höchster Punkt', value: meters(tour.max_ele) },
                { label: 'Tiefster Punkt', value: meters(tour.min_ele) },
              ]}
            />
          </Card>
        )}

        {hasSpeed && (
          <Card style={{ gap: 12 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }}>Tempo</Text>
            <ProfileChart
              unit="km/h"
              color={c.elevation}
              bands={speeds?.colors}
              minRange={5}
              height={110}
              data={profile.map((p) => ({ x: p.d, y: p.speed == null ? null : p.speed * 3.6 }))}
              background={profile.map((p) => p.ele)}
            />
            {speeds && <SpeedLegendBlock steps={speeds.steps} height={hasEle} />}
            <ValueGrid
              columns={2}
              items={[
                { label: 'Ø-Tempo', value: kmh(tour.avg_speed) },
                { label: 'Max. Tempo', value: kmh(tour.max_speed) },
              ]}
            />
          </Card>
        )}

        {ways && (
          <Card style={{ gap: 10 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }}>Wegarten</Text>
            <WayBar ways={ways} />
          </Card>
        )}

        <Text style={{ fontSize: 12, color: c.muted, textAlign: 'right' }}>🐝 Summit</Text>
      </View>
    </View>
  );
}

export async function shareTourImage(ref: RefObject<View | null>) {
  if (!ref.current) return;
  const uri = await captureRef(ref, { format: 'jpg', quality: 0.92, result: 'tmpfile' });
  await Sharing.shareAsync(uri, { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: 'Übersicht als Bild teilen' });
}
