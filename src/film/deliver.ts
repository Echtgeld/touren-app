import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';

/** Teilen-Menü des iPhones, z. B. für WhatsApp. Für den Browser gilt deliver.web.ts. */
export const shareFilm = (uri: string) => Sharing.shareAsync(uri, { mimeType: 'video/mp4', UTI: 'public.mpeg-4', dialogTitle: 'Film teilen' });

/** Film in der Fotos-App ablegen. Braucht nur das Recht zum Hinzufügen, danach fragt iOS beim ersten Mal selbst. */
export async function saveFilm(uri: string) {
  try {
    await MediaLibrary.saveToLibraryAsync(uri);
  } catch {
    throw new Error('Der Film konnte nicht gespeichert werden. Prüfe, ob genug Speicher frei ist und ob Summit in den iPhone-Einstellungen unter Summit → Fotos Bilder hinzufügen darf.');
  }
  Alert.alert('Gespeichert', 'Der Film liegt jetzt in deiner Fotos-App.');
}
