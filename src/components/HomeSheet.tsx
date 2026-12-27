import * as Location from 'expo-location';
import { Alert } from 'react-native';

import { PlaceSheet } from '@/components/PlaceSheet';
import { getHome, setHome } from '@/lib/home';
import { lookupAddress } from '@/lib/places';

/** Zuhause festlegen oder ändern: Adresse suchen oder den eigenen Standort nehmen. Beim Ändern steht die jetzige Adresse schon im Suchfeld. */
export function HomeSheet({ visible, near, onClose, onSaved }: {
  visible: boolean;
  near: [number, number] | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const home = visible ? getHome() : null;
  async function useHere() {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') throw new Error('nicht erlaubt');
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const name = (await lookupAddress(coords.latitude, coords.longitude)) ?? `Standort ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`;
      setHome({ name, lon: coords.longitude, lat: coords.latitude });
      onSaved();
    } catch {
      Alert.alert('Kein Standort', 'Der Standort ist nicht verfügbar. Suche stattdessen nach deiner Adresse.');
    }
  }
  return (
    <PlaceSheet
      visible={visible}
      title={home ? 'Zuhause ändern' : 'Zuhause festlegen'}
      initial={home?.name}
      near={near}
      onHere={useHere}
      hint={home ? `Zurzeit: ${home.name}` : 'Ändern oder entfernen kannst du es in den Einstellungen unter „Zuhause“.'}
      onPick={(p) => {
        setHome({ name: p.address ?? p.name, lon: p.lon, lat: p.lat });
        onSaved();
      }}
      onClose={onClose}
    />
  );
}
