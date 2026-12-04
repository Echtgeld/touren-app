import { StyleSheet, Text, View } from 'react-native';

import { colors, radius } from '@/theme/colors';

export type Stat = { label: string; value: string };

export function StatGrid({ stats, compact }: { stats: Stat[]; compact?: boolean }) {
  return (
    <View style={styles.grid}>
      {stats.map((s) => (
        <View key={s.label} style={[styles.tile, compact && styles.tileCompact]}>
          <Text style={[styles.value, compact && styles.valueCompact]} numberOfLines={1} adjustsFontSizeToFit>
            {s.value}
          </Text>
          <Text style={styles.label}>{s.label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    flexBasis: '30%',
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.m,
    paddingVertical: 12,
    paddingHorizontal: 12,
    gap: 2,
  },
  tileCompact: { paddingVertical: 8, backgroundColor: 'transparent', paddingHorizontal: 4 },
  value: { fontSize: 20, fontWeight: '800', color: colors.text },
  valueCompact: { fontSize: 22 },
  label: { fontSize: 12, color: colors.textMuted },
});
