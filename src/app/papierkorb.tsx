import { router, Stack, useFocusEffect } from 'expo-router';
import { ArchiveRestore, Trash } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Text, View } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { OptionSheet } from '@/components/OptionSheet';
import { TourRow } from '@/components/TourRow';
import { Button } from '@/components/ui';
import { clearTrash, getSport, restoreFromTrash, trashItems } from '@/lib/db';
import { dateLong, km } from '@/lib/format';
import { PAGE } from '@/lib/platform';
import { TRASH_DAYS, type TrashItem } from '@/lib/trash';
import { useColors } from '@/theme/colors';

const daysLeft = (x: TrashItem) => Math.max(1, Math.ceil(TRASH_DAYS - (Date.now() - x.at) / 86_400_000));

/** Gelöschte Touren und Planungen der letzten 30 Tage: wiederherstellen oder endgültig löschen */
export default function TrashScreen() {
  const c = useColors();
  const [items, setItems] = useState<TrashItem[]>([]);
  const [picked, setPicked] = useState<TrashItem | null>(null);
  const reload = useCallback(() => setItems(trashItems()), []);
  useFocusEffect(reload);

  function restore(x: TrashItem) {
    const id = restoreFromTrash(x.uid);
    reload();
    if (!id) return Alert.alert('Nicht möglich', `„${x.name}“ ist schon wieder vorhanden.`);
    Alert.alert('Wiederhergestellt', `„${x.name}“ steht wieder unter „${x.kind === 'tours' ? 'Touren' : 'Planen'}“.`, [
      { text: 'Öffnen', onPress: () => router.push(x.kind === 'tours' ? `/tour/${id}` : `/plan/${id}`) },
      { text: 'OK', style: 'cancel' },
    ]);
  }
  function remove(x?: TrashItem) {
    Alert.alert(x ? `„${x.name}“ endgültig löschen?` : 'Papierkorb leeren?', 'Das kann nicht rückgängig gemacht werden.', [
      { text: 'Abbrechen', style: 'cancel' },
      { text: x ? 'Löschen' : 'Leeren', style: 'destructive', onPress: () => { clearTrash(x?.uid); reload(); } },
    ]);
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Papierkorb' }} />
      <FlatList
        style={{ backgroundColor: c.bg }}
        contentContainerStyle={[{ padding: 16, gap: 4, paddingBottom: 40 }, PAGE]}
        data={items}
        keyExtractor={(x) => x.uid}
        ListHeaderComponent={items.length ? (
          <View style={{ gap: 12, marginBottom: 8 }}>
            <Text style={{ fontSize: 15, lineHeight: 21, color: c.muted }}>Gelöschtes bleibt {TRASH_DAYS} Tage hier. Zum Wiederherstellen antippen.</Text>
          </View>
        ) : null}
        ListEmptyComponent={<EmptyState icon={Trash} title="Papierkorb ist leer" text={`Gelöschte Touren und Planungen bleiben hier ${TRASH_DAYS} Tage und lassen sich wiederherstellen.`} />}
        ListFooterComponent={items.length ? <Button style={{ marginTop: 12 }} variant="secondary" icon={Trash} title="Papierkorb leeren" onPress={() => remove()} /> : null}
        renderItem={({ item }) => {
          const left = daysLeft(item);
          return (
            <TourRow
              id={null}
              line={item.line}
              icon={getSport(item.sport)?.icon}
              name={item.name}
              rating={null}
              values={[item.kind === 'tours' ? 'Tour' : 'Planung', km(item.distance), dateLong(item.date)]}
              info={[`Gelöscht am ${dateLong(item.at)}`, left === 1 ? 'noch 1 Tag' : `noch ${left} Tage`]}
              onPress={() => setPicked(item)}
            />
          );
        }}
      />
      <OptionSheet
        visible={!!picked}
        title={picked?.name ?? ''}
        value=""
        options={[
          { id: 'back', label: 'Wiederherstellen', icon: <ArchiveRestore size={22} color={c.text} /> },
          { id: 'delete', label: 'Endgültig löschen', icon: <Trash size={22} color={c.danger} /> },
        ]}
        onSelect={(id) => {
          const x = picked;
          // erst das Fenster schließen lassen, dann die Rückfrage zeigen
          if (x) setTimeout(() => (id === 'back' ? restore(x) : remove(x)), 350);
        }}
        onClose={() => setPicked(null)}
      />
    </>
  );
}
