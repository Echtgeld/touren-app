import { File as StoredFile } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';

/** Film herunterladen */
export const saveFilm = (uri: string) => Sharing.shareAsync(uri);

/** Teilen-Dialog von Windows. Geht das im Browser nicht, wird der Film heruntergeladen, damit man ihn selbst verschicken kann. */
export async function shareFilm(uri: string) {
  // expo-file-system ist am PC ein Ersatzmodul, dessen Dateien ihren Inhalt als Blob halten
  const stored = new StoredFile(uri) as StoredFile & { blob: Blob };
  const data: ShareData = { files: [new File([stored.blob], stored.name, { type: 'video/mp4' })] };
  if (navigator.canShare?.(data)) {
    try {
      await navigator.share(data);
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return; // Fenster geschlossen
    }
  }
  await saveFilm(uri);
  Alert.alert('Film heruntergeladen', 'Dieser Browser kann den Film nicht direkt teilen. Er liegt jetzt in deinen Downloads. Zieh ihn von dort in den Chat, z. B. in WhatsApp Web.');
}
