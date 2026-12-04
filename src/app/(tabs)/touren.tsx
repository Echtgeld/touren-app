import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { listTours, type Tour } from '@/lib/db';
import { dateLong, duration, km, meters } from '@/lib/format';
import { sportOf } from '@/lib/sports';
import { colors, radius } from '@/theme/colors';

export default function ToursScreen() {
  const [tours, setTours] = useState<Tour[]>([]);

  useFocusEffect(useCallback(() => setTours(listTours()), []));

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      data={tours}
      keyExtractor={(t) => String(t.id)}
      ListEmptyComponent={
        <EmptyState
          icon="trail-sign"
          title="Noch keine Touren"
          text="Starte deine erste Aufzeichnung. Deine Touren werden nur auf diesem iPhone gespeichert."
        />
      }
      renderItem={({ item }) => {
        const sport = sportOf(item.sport);
        return (
          <Pressable style={styles.card} onPress={() => router.push(`/tour/${item.id}`)}>
            <View style={styles.iconCircle}>
              <Ionicons name={sport.icon} size={22} color={colors.primary} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
              <Text style={styles.date}>{dateLong(item.started_at)}</Text>
              <Text style={styles.values}>
                {km(item.distance)} · {duration(item.moving_time)} · ↑ {meters(item.ascent)} · ↓ {meters(item.descent)}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.m,
    backgroundColor: colors.surface,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontSize: 16, fontWeight: '700', color: colors.text },
  date: { fontSize: 13, color: colors.textMuted },
  values: { fontSize: 14, color: colors.text },
});
