import { ScrollView, StyleSheet } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { colors } from '@/theme/colors';

export default function ToursScreen() {
  return (
    <ScrollView style={styles.container}>
      <EmptyState
        icon="trail-sign"
        title="Noch keine Touren"
        text="Starte deine erste Aufzeichnung. Deine Touren werden nur auf diesem iPhone gespeichert."
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({ container: { flex: 1, backgroundColor: colors.background } });
