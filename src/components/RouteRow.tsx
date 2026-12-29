import { router } from 'expo-router';
import { ArrowDown, ArrowUp, ChevronRight, Equal } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { RouteThumb } from '@/components/RouteThumb';
import { km, timeOnly } from '@/lib/format';
import { fastest, type RouteGroup, routeName } from '@/lib/sameRoute';
import { trendColor, useColors } from '@/theme/colors';

/** Eine Strecke in der Liste „Meine Strecken“: Karte, Anzahl, Bestzeit und ob die letzte Fahrt schneller war */
export function RouteRow({ group, first, still }: { group: RouteGroup; first?: boolean; /** im geteilten Bild, ohne Pfeil zum Öffnen */ still?: boolean }) {
  const c = useColors();
  const best = fastest(group.runs);
  const timed = group.runs.filter((t) => t.moving_time > 0);
  const diff = timed.length > 1 ? Math.round(timed[0].moving_time - timed[1].moving_time) : null;
  const Arrow = !diff ? Equal : diff < 0 ? ArrowUp : ArrowDown;
  return (
    <Pressable
      onPress={() => router.push(`/strecke/${group.base.id}`)}
      style={({ pressed }) => [styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }, pressed && { opacity: 0.6 }]}
    >
      <RouteThumb line={group.base.line} id={group.base.id} size={72} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ fontSize: 17, fontWeight: '700', color: c.text }} numberOfLines={1}>{routeName(group)}</Text>
        <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>
          {group.runs.length}× · {km(group.base.distance)}
        </Text>
        {best && <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>Bestzeit {timeOnly(best.moving_time)}</Text>}
        {diff != null && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Arrow size={15} strokeWidth={2.6} color={trendColor(c, diff < 0)} />
            <Text style={{ flex: 1, fontSize: 13, fontWeight: '600', color: trendColor(c, diff < 0) }} numberOfLines={1}>
              {diff === 0 ? 'zuletzt gleich schnell' : `zuletzt ${timeOnly(Math.abs(diff))} ${diff < 0 ? 'schneller' : 'langsamer'}`}
            </Text>
          </View>
        )}
      </View>
      {!still && <ChevronRight size={20} color={c.muted} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
});
