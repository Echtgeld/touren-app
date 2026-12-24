import * as Location from 'expo-location';
import { Alert } from 'react-native';

import { PlaceSheet } from '@/components/PlaceSheet';
import { setHome } from '@/lib/home';

/** Zuhause festlegen: Adresse suchen oder den aktuellen Standort nehmen */
export function HomeSheet({ visible, near, onClose, onSaved }: {
  visible: boolean;
  near: [number, number] | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  async function useHere() {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') throw new Error('nicht erlaubt');
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setHome({ name: `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`, lon: coords.longitude, lat: coords.latitude });
      onSaved();
    } catch {
      Alert.alert('Kein Standort', 'Der Standort ist nicht verfügbar. Suche stattdessen nach deiner Adresse.');
    }
  }
  return (
    <PlaceSheet
      visible={visible}
      title="Zuhause festlegen"
      near={near}
      onHere={useHere}
      hint="Ändern oder entfernen kannst du es in den Einstellungen unter „Zuhause“."
      onPick={(p) => {
        setHome({ name: p.name, lon: p.lon, lat: p.lat });
        onSaved();
      }}
      onClose={onClose}
    />
  );
}
