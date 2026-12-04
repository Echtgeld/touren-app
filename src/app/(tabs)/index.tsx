import Ionicons from '@expo/vector-icons/Ionicons';
import { Camera, Map, UserLocation } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius } from '@/theme/colors';
import { MAP_STYLE_URL } from '@/theme/map';

export default function RecordScreen() {
  const insets = useSafeAreaInsets();
  const [hasPermission, setHasPermission] = useState(false);

  useEffect(() => {
    Location.requestForegroundPermissionsAsync().then(({ status }) => {
      setHasPermission(status === 'granted');
    });
  }, []);

  return (
    <View style={styles.container}>
      <Map style={StyleSheet.absoluteFill} mapStyle={MAP_STYLE_URL} logo={false} compass>
        <Camera
          initialViewState={{ center: [10.45, 51.16], zoom: 5 }}
          trackUserLocation={hasPermission ? 'default' : undefined}
        />
        {hasPermission && <UserLocation />}
      </Map>

      <View style={[styles.topBar, { top: insets.top + 8 }]}>
        <Text style={styles.title}>Touren</Text>
        {!hasPermission && <Text style={styles.hint}>Standortfreigabe fehlt</Text>}
      </View>

      <View style={styles.bottomArea}>
        <Pressable
          style={({ pressed }) => [styles.startButton, pressed && { backgroundColor: colors.primaryDark }]}
          onPress={() =>
            Alert.alert('Bald verfügbar', 'Die Aufzeichnung kommt mit dem nächsten Update.')
          }
        >
          <Ionicons name="play" size={22} color="#fff" />
          <Text style={styles.startText}>Aufzeichnung starten</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  topBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    backgroundColor: colors.background,
    borderRadius: radius.m,
    paddingVertical: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  title: { fontSize: 20, fontWeight: '800', color: colors.text },
  hint: { fontSize: 13, color: colors.route },
  bottomArea: { position: 'absolute', left: 16, right: 16, bottom: 16 },
  startButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  startText: { color: '#fff', fontSize: 17, fontWeight: '700' },
});
