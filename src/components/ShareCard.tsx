import * as Sharing from 'expo-sharing';
import { Mountain, Star } from 'lucide-react-native';
import type { RefObject } from 'react';
import { Image, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { ProfileChart } from '@/components/ProfileChart';
import { RouteThumb } from '@/components/RouteThumb';
import { Card, ValueGrid } from '@/components/ui';
import type { Tour } from '@/lib/db';
import { dateLong, duration, km, kmh, meters } from '@/lib/format';
import { GRADE_COLORS, type ProfilePoint } from '@/lib/geo';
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
  const hasEle = profile.some((p) => p.ele != null);
  const hasSpeed = profile.some((p) => p.speed != null);
  const shownPeaks = peaks.slice(0, 8);
  return (
    <View ref={ref} collapsable={false} style={{ width: W, backgroundColor: c.bg }}>
      <View style={{ width: W, height: 280, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
        {mapImage ? <Image source={{ uri: mapImage }} style={{ width: W, height: 280 }} /> : <RouteThumb line={tour.line} size={240} />}
      </View>
      <View style={{ padding: 14, gap: 12 }}>
        <View style={{ gap: 3 }}>
          {/* Langer Name wird umgebrochen, nicht abgeschnitten */}
          <Text style={{ fontSize: 22, fontWeight: '800', color: c.text }}>{tour.name}</Text>
          <Text style={{ fontSize: 14, color: c.muted }}>
            {sportName} · {dateLong(tour.started_at)}
            {tour.place ? ` · ${tour.place}` : ''}
          </Text>
          {tour.rating != null && tour.rating > 0 && (
            <View style={{ flexDirection: 'row', gap: 2, marginTop: 2 }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} size={16} color="#F08C00" fill={n <= tour.rating! ? '#F08C00' : 'transparent'} />
              ))}
            </View>
          )}
        </View>

        <Card>
          <ValueGrid
            columns={2}
            items={[
              { label: 'Zeit', value: duration(tour.moving_time) },
              { label: 'Distanz', value: km(tour.distance) },
              { label: 'Ø-Tempo', value: kmh(tour.avg_speed) },
              { label: 'Aufstieg', value: meters(tour.ascent) },
            ]}
          />
        </Card>

        {tour.notes ? (
          <Card>
            <Text style={{ fontSize: 15, color: c.text, lineHeight: 21 }}>{tour.notes}</Text>
          </Card>
        ) : null}

        {peaks.length > 0 && (
          <Card style={{ gap: 8 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }}>{peaks.length === 1 ? '1 Gipfel' : `${peaks.length} Gipfel`}</Text>
            {shownPeaks.map((p) => (
              <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#8A5A2B', alignItems: 'center', justifyContent: 'center' }}>
                  <Mountain size={14} color="#fff" />
                </View>
                <Text style={{ flex: 1, fontSize: 15, color: c.text }}>{p.name}</Text>
                {p.ele != null && <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }}>{meters(p.ele)}</Text>}
              </View>
            ))}
            {peaks.length > shownPeaks.length && (
              <Text style={{ fontSize: 13, color: c.muted }}>und {peaks.length - shownPeaks.length} weitere</Text>
            )}
          </Card>
        )}

        {hasEle && (
          <Card style={{ gap: 12 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }}>Höhenprofil</Text>
            <ProfileChart unit="m" color={c.accent} height={130} data={profile.map((p) => ({ x: p.d, y: p.ele }))} bands={grades} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              {[...GRADE_COLORS].reverse().map((g) => (
                <View key={g.color} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: g.color }} />
                  <Text style={{ fontSize: 13, color: c.muted }}>{g.label}</Text>
                </View>
              ))}
            </View>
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
              color={c.route}
              minRange={5}
              height={110}
              data={profile.map((p) => ({ x: p.d, y: p.speed == null ? null : p.speed * 3.6 }))}
              background={profile.map((p) => p.ele)}
            />
            <ValueGrid
              columns={2}
              items={[
                { label: 'Ø-Tempo', value: kmh(tour.avg_speed) },
                { label: 'Max. Tempo', value: kmh(tour.max_speed) },
              ]}
            />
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
