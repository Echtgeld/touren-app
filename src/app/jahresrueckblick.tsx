import * as Sharing from 'expo-sharing';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Mountain, Share2, Star } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { SportDots, useSportSwipe } from '@/components/SportSwipe';
import { Button } from '@/components/ui';
import { getSport, listPeakVisits, listSports, listTours, type Tour } from '@/lib/db';
import { dateLong, duration, km, meters } from '@/lib/format';
import { summarizePeaks } from '@/lib/peakStats';
import { radius, sportColor, useColors } from '@/theme/colors';

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const W = 390;

const big = (n: number) => Math.round(n).toLocaleString('de-DE');

/** Jahresrückblick: das Jahr auf einen Blick, auch als Bild zum Teilen */
export default function YearReview() {
  const c = useColors();
  const p = useLocalSearchParams<{ year?: string; sport?: string }>();
  const year = Number(p.year) || new Date().getFullYear();
  const [sportSel, setSportSel] = useState(p.sport || 'alle');
  const sport = sportSel !== 'alle' ? sportSel : null;
  // Seitlich wischen wechselt die Sportart (nur Sportarten mit Touren in diesem Jahr)
  const swipeInfo = useMemo(() => {
    const from = new Date(year, 0, 1).getTime();
    const to = new Date(year + 1, 0, 1).getTime();
    const used = new Set(listTours().filter((t) => t.started_at >= from && t.started_at < to).map((t) => t.sport));
    const list = listSports().map((s, i) => ({ s, i })).filter((x) => used.has(x.s.id));
    return { ids: ['alle', ...list.map((x) => x.s.id)], colors: Object.fromEntries(list.map((x) => [x.s.id, sportColor(x.i)])) };
  }, [year]);
  const swipe = useSportSwipe(swipeInfo.ids, sportSel, setSportSel);
  const ref = useRef<View>(null);
  const [busy, setBusy] = useState(false);

  const data = useMemo(() => {
    const from = new Date(year, 0, 1).getTime();
    const to = new Date(year + 1, 0, 1).getTime();
    const prevFrom = new Date(year - 1, 0, 1).getTime();
    const all = listTours().filter((t) => !sport || t.sport === sport);
    const tours = all.filter((t) => t.started_at >= from && t.started_at < to);
    const prev = all.filter((t) => t.started_at >= prevFrom && t.started_at < from);
    const sum = (list: Tour[], f: (t: Tour) => number) => list.reduce((a, t) => a + f(t), 0);
    const distance = sum(tours, (t) => t.distance);
    const prevDistance = sum(prev, (t) => t.distance);
    const months = MONTHS.map((_, m) => sum(tours.filter((t) => new Date(t.started_at).getMonth() === m), (t) => t.distance));
    const bestMonth = months.reduce((b, v, i) => (v > months[b] ? i : b), 0);
    const days = new Set(tours.map((t) => new Date(t.started_at).toDateString())).size;
    const top = (f: (t: Tour) => number) => tours.reduce<Tour | null>((a, t) => (!a || f(t) > f(a) ? t : a), null);
    const visits = listPeakVisits().filter((v) => (!sport || v.sport === sport) && v.started_at >= from && v.started_at < to);
    const peaks = summarizePeaks(visits);
    const sports = listSports()
      .map((s, i) => ({ s, i, d: sum(tours.filter((t) => t.sport === s.id), (t) => t.distance), n: tours.filter((t) => t.sport === s.id).length }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.d - a.d);
    const rated = tours.filter((t) => (t.rating ?? 0) > 0).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.distance - a.distance)[0] ?? null;
    return {
      tours,
      distance,
      change: prevDistance > 0 ? Math.round(((distance - prevDistance) / prevDistance) * 100) : null,
      ascent: sum(tours, (t) => t.ascent),
      moving: sum(tours, (t) => t.moving_time),
      months,
      bestMonth,
      days,
      longest: top((t) => t.distance),
      climb: top((t) => t.ascent),
      highest: top((t) => t.max_ele ?? -Infinity),
      peaks,
      topPeak: peaks.list[0] ?? null,
      sports,
      rated,
    };
  }, [year, sport]);

  async function share() {
    if (!ref.current) return;
    setBusy(true);
    try {
      const uri = await captureRef(ref, { format: 'jpg', quality: 0.92, result: 'tmpfile' });
      await Sharing.shareAsync(uri, { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: `Jahresrückblick ${year}` });
    } catch (e) {
      Alert.alert('Teilen nicht möglich', String(e));
    } finally {
      setBusy(false);
    }
  }

  const maxMonth = Math.max(...data.months, 1);
  const sportName = sport ? getSport(sport)?.name : null;
  const tile = (label: string, value: string) => (
    <View key={label} style={[styles.tile, { backgroundColor: c.surface }]}>
      <Text style={{ fontSize: 13, color: c.muted }}>{label}</Text>
      <Text style={{ fontSize: 24, fontWeight: '800', color: c.text }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
  const highlight = (label: string, t: Tour | null, value: string) =>
    t ? (
      <Pressable key={label} onPress={() => router.push(`/tour/${t.id}`)} style={[styles.hl, { borderTopColor: c.line }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 13, color: c.muted }}>{label}</Text>
          <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }} numberOfLines={2}>{t.name}</Text>
          <Text style={{ fontSize: 12, color: c.muted }}>{dateLong(t.started_at)}</Text>
        </View>
        <Text style={{ fontSize: 17, fontWeight: '800', color: c.text }}>{value}</Text>
      </Pressable>
    ) : null;

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: `Jahresrückblick ${year}` }} />
      <View style={{ flex: 1, backgroundColor: c.bg }} {...swipe}>
      <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ alignItems: 'center', paddingBottom: 40 }}>
        <View style={{ paddingTop: 10, gap: 4, alignItems: 'center' }}>
          <SportDots ids={swipeInfo.ids} value={sportSel} colors={swipeInfo.colors} />
          {swipeInfo.ids.length > 1 && <Text style={{ fontSize: 12, color: c.muted }}>Seitlich wischen für andere Sportart</Text>}
        </View>
        <View ref={ref} collapsable={false} style={{ width: W, backgroundColor: c.bg, padding: 14, gap: 12 }}>
          <View style={[styles.hero, { backgroundColor: c.accent }]}>
            <Text style={{ color: c.onAccent, fontSize: 15, fontWeight: '600' }}>Mein Jahr{sportName ? ` · ${sportName}` : ''}</Text>
            <Text style={{ color: c.onAccent, fontSize: 44, fontWeight: '900', letterSpacing: -1 }}>{year}</Text>
            <Text style={{ color: c.onAccent, fontSize: 30, fontWeight: '800' }}>{km(data.distance)}</Text>
            {data.change != null && (
              <Text style={{ color: c.onAccent, fontSize: 14, fontWeight: '600' }}>
                {data.change >= 0 ? '+' : ''}{data.change} % gegenüber {year - 1}
              </Text>
            )}
          </View>

          {data.tours.length === 0 ? (
            <Text style={{ color: c.muted, fontSize: 15, textAlign: 'center', padding: 20 }}>In diesem Jahr gibt es noch keine Touren.</Text>
          ) : (
            <>
              <View style={styles.tiles}>
                {tile('Touren', big(data.tours.length))}
                {tile('Aktive Tage', big(data.days))}
                {tile('Höhenmeter', meters(data.ascent))}
                {tile('Bewegungszeit', duration(data.moving))}
                {tile('Verschiedene Gipfel', big(data.peaks.list.length))}
                {tile('Gipfelbesuche', big(data.peaks.visits))}
              </View>

              <View style={[styles.card, { backgroundColor: c.surface }]}>
                <Text style={[styles.h, { color: c.text }]}>Kilometer je Monat</Text>
                <View style={styles.bars}>
                  {data.months.map((v, i) => (
                    <View key={i} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                      <View style={{ height: 90, justifyContent: 'flex-end', width: '70%' }}>
                        <View style={{ height: Math.max(2, (v / maxMonth) * 90), borderRadius: 4, backgroundColor: i === data.bestMonth && v > 0 ? c.accent : c.line }} />
                      </View>
                      <Text style={{ fontSize: 10, color: c.muted }}>{MONTHS[i]}</Text>
                    </View>
                  ))}
                </View>
                {data.months[data.bestMonth] > 0 && (
                  <Text style={{ fontSize: 13, color: c.muted }}>
                    Stärkster Monat: {new Date(year, data.bestMonth, 1).toLocaleDateString('de-DE', { month: 'long' })} mit {km(data.months[data.bestMonth])}
                  </Text>
                )}
              </View>

              <View style={[styles.card, { backgroundColor: c.surface }]}>
                <Text style={[styles.h, { color: c.text }]}>Highlights</Text>
                {highlight('Längste Tour', data.longest, km(data.longest?.distance ?? 0))}
                {highlight('Größter Aufstieg', data.climb, meters(data.climb?.ascent ?? 0))}
                {highlight('Höchster Punkt', data.highest, meters(data.highest?.max_ele ?? null))}
                {data.rated && (
                  <Pressable onPress={() => router.push(`/tour/${data.rated!.id}`)} style={[styles.hl, { borderTopColor: c.line }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, color: c.muted }}>Lieblingstour</Text>
                      <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }} numberOfLines={2}>{data.rated.name}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 1 }}>
                      {Array.from({ length: data.rated.rating ?? 0 }, (_, i) => <Star key={i} size={15} color="#F59F00" fill="#F59F00" />)}
                    </View>
                  </Pressable>
                )}
                {data.topPeak && (
                  <View style={[styles.hl, { borderTopColor: c.line }]}>
                    <Mountain size={20} color={c.accent} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, color: c.muted }}>Höchster Gipfel</Text>
                      <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }}>{data.topPeak.name}</Text>
                    </View>
                    <Text style={{ fontSize: 17, fontWeight: '800', color: c.text }}>{meters(data.topPeak.ele)}</Text>
                  </View>
                )}
              </View>

              {!sport && data.sports.length > 1 && (
                <View style={[styles.card, { backgroundColor: c.surface }]}>
                  <Text style={[styles.h, { color: c.text }]}>Sportarten</Text>
                  <View style={{ flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden' }}>
                    {data.sports.map((x) => (
                      <View key={x.s.id} style={{ flex: Math.max(x.d, 1), backgroundColor: sportColor(x.i) }} />
                    ))}
                  </View>
                  {data.sports.map((x) => (
                    <View key={x.s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: sportColor(x.i) }} />
                      <Text style={{ flex: 1, color: c.text }}>{x.s.name}</Text>
                      <Text style={{ color: c.muted }}>{x.n}× · {km(x.d)}</Text>
                    </View>
                  ))}
                </View>
              )}
            </>
          )}
          <Text style={{ textAlign: 'center', color: c.muted, fontSize: 12 }}>Summit</Text>
        </View>

        <View style={{ width: W, paddingHorizontal: 14 }}>
          <Button icon={Share2} title={busy ? 'Bild wird erstellt …' : 'Als Bild teilen'} onPress={share} />
        </View>
      </ScrollView>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.card, padding: 18, gap: 2 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: (W - 28 - 8) / 2, borderRadius: radius.card, padding: 12, gap: 2 },
  card: { borderRadius: radius.card, padding: 14, gap: 8 },
  h: { fontSize: 17, fontWeight: '700' },
  bars: { flexDirection: 'row', alignItems: 'flex-end' },
  hl: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
});
