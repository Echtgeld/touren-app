import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

/** Foto aus der Fotos-App wählen, quadratisch zuschneiden und in der App ablegen. Liefert die Datei-Adresse. */
export async function pickAvatarPhoto(): Promise<string | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
  if (res.canceled || !res.assets[0]) return null;
  const target = new File(Paths.document, `profilbild-${Date.now()}.jpg`);
  new File(res.assets[0].uri).copy(target);
  return target.uri;
}
