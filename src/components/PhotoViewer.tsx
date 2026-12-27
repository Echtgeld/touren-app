import { X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { FlatList, Image, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { TourPhoto } from '@/lib/photos';

/** Fotos einer Tour groß: nach links und rechts wischen, Antippen oder X schließt. `index` = null: geschlossen */
export function PhotoViewer({ photos, index, onClose }: { photos: TourPhoto[]; index: number | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (index != null) setAt(index);
  }, [index]);
  return (
    <Modal visible={index != null} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.bg}>
        {index != null && (
          <FlatList
            // neu anlegen, wenn sich die Breite ändert, sonst stünde es zwischen zwei Fotos
            key={width}
            horizontal
            pagingEnabled
            data={photos}
            keyExtractor={(p) => p.id}
            initialScrollIndex={index}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            initialNumToRender={1}
            windowSize={3}
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={32}
            onScroll={(e) => setAt(Math.min(photos.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width))))}
            renderItem={({ item }) => (
              <Pressable onPress={onClose} style={{ width, justifyContent: 'center' }}>
                <Image source={{ uri: item.uri }} style={{ width, height: '80%' }} resizeMode="contain" />
              </Pressable>
            )}
          />
        )}
        <View pointerEvents="box-none" style={[styles.head, { top: insets.top + 12 }]}>
          <Text style={styles.count}>{photos.length > 1 ? `${at + 1} von ${photos.length}` : ''}</Text>
          <Pressable hitSlop={12} onPress={onClose} accessibilityRole="button" accessibilityLabel="Schließen">
            <X size={24} color="#fff" />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)' },
  head: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  count: { fontSize: 15, fontWeight: '600', color: '#fff' },
});
