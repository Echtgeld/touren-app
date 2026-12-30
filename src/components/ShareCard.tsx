import * as Sharing from 'expo-sharing';
import { Star } from 'lucide-react-native';
import { type RefObject, useMemo } from 'react';
import { Image, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { HeightHint, SpeedLegend } from '@/components/ChartLegend';
import { GradeLegend } from '@/components/GradeLegend';
import { PeakRow } from '@/components/TourCards';
import { WayBar } from '@/components/WayBar';
import type { WayMix } from '@/lib/routing';
import { ProfileChart } from '@/components/ProfileChart';
import { RouteThumb } from '@/components/RouteThumb';
import { Card, ValueGrid } from '@/components/ui';
import { SixValues } from '@/components/Tiles';
import type { Tour } from '@/lib/db';
import { tourPlace } from '@/lib/places';
import { dateLong, duration, kmh, meters, kmExact } from '@/lib/format';
import { type ProfilePoint, speedColors } from '@/lib/geo';
import { profileColors } from '@/lib/defaults';
import { elevationValues, speedValues } from '@/lib/profileValues';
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
}: {
  ref: RefObject<View | null>;
  tour: Tour;
  sportName: string;
  mapImage: string | null;
  peaks: { id: number; name: string; ele: number | null }[];
  profile: ProfilePoint[];
  grades: (string | null)[];
}) {
  const c = useColors();
  const colors = profileColors();
  const hasEle = profile.some((p) => p.ele != null);
  let ways: WayMix | null = null;
  try {
    ways = tour.ways ? (JSON.parse(tour.ways) as WayMix) : null;
  } catch {
    ways = null;
  }
  const speeds = useMemo(() => speedColors(profile), [profile]);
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

        <SixValues
          items={[
            { label: 'Zeit', value: duration(tour.moving_time) },
            { label: 'Distanz', value: kmExact(tour.distance) },
            { label: 'Ø-Tempo', value: kmh(tour.avg_speed) },
            { label: 'Aufstieg', value: meters(tour.ascent) },
            { label: 'Abstieg', value: meters(tour.descent) },
            { label: 'Gipfel', value: String(peaks.length) },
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
              <PeakRow key={p.id} name={p.name} ele={p.ele} />
            ))}
          </Card>
        )}

        {hasEle && (
          <Card style={{ gap: 12 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }}>Höhenprofil</Text>
            <ValueGrid items={elevationValues(profile, null, { ascent: tour.ascent, descent: tour.descent, max: tour.max_ele, min: tour.min_ele })} columns={4} fixed />
            <ProfileChart unit="m" color={c.elevation} height={130} data={profile.map((p) => ({ x: p.d, y: p.ele }))} bands={colors.heightChart ? grades : undefined} />
            {colors.heightChart && <GradeLegend />}
          </Card>
        )}

        {hasSpeed && (
          <Card style={{ gap: 12 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }}>Tempo</Text>
            <ValueGrid items={speedValues(profile, null, tour)} columns={4} fixed />
            <ProfileChart
              unit="km/h"
              color={colors.speedChart ? c.elevation : c.route}
              bands={colors.speedChart ? speeds?.colors : undefined}
              fill={false}
              minRange={5}
              height={110}
              data={profile.map((p) => ({ x: p.d, y: p.speed == null ? null : p.speed * 3.6 }))}
              background={profile.map((p) => p.ele)}
            />
            {speeds && colors.speedChart && <SpeedLegend {...speeds} />}
            {hasEle && <HeightHint />}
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
