import { Alert } from 'react-native';

import { File as StoredFile } from './fileSystem';

/** Datei herunterladen */
export function download(uri: string, name = new StoredFile(uri).name) {
  const a = document.createElement('a');
  a.href = uri;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Teilen-Dialog von Windows. Muss direkt nach einem Klick aufgerufen werden, sonst lehnt der Browser ab.
 * Kann er nicht teilen, wird die Datei heruntergeladen, damit man sie selbst verschicken kann.
 */
export async function shareBlob(blob: Blob, name: string, uri: string) {
  const data: ShareData = { files: [new File([blob], name, { type: blob.type })] };
  if (navigator.canShare?.(data)) {
    try {
      await navigator.share(data);
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return; // Fenster geschlossen
    }
  }
  download(uri, name);
  Alert.alert('Datei heruntergeladen', 'Dieser Browser kann sie nicht direkt teilen. Sie liegt jetzt in deinen Downloads. Zieh sie von dort in den Chat, z. B. in WhatsApp.');
}

/** Ersatz für expo-sharing: Bilder am PC teilen oder speichern, GPX speichern */
export async function shareAsync(uri: string, options?: { dialogTitle?: string; mimeType?: string }) {
  if (!options?.mimeType?.startsWith('image/')) {
    download(uri);
    // Chrome und Edge lassen beim Teilen nur bestimmte Dateitypen zu (Bilder, Videos, PDF, Text), GPX gehört nicht dazu
    if (options?.mimeType?.includes('gpx')) {
      Alert.alert('GPX gespeichert', 'Die Datei liegt in deinen Downloads. Chrome und Edge können GPX-Dateien nicht direkt teilen. Zum Verschicken zieh sie in den Chat, z. B. in WhatsApp.');
    }
    return;
  }
  const kind = options.dialogTitle?.startsWith('Statistik') ? 'Statistik' : 'Tour';
  const name = `Summit ${kind} ${new Date().toISOString().slice(0, 10)}.jpg`;
  const blob = await (await fetch(uri)).blob();
  // Erst fragen: Das Bild braucht ein paar Sekunden, danach gilt der erste Klick für den Browser nicht mehr
  Alert.alert('Dein Bild ist fertig', undefined, [
    { text: 'Teilen', onPress: () => void shareBlob(blob, name, uri) },
    { text: 'Speichern', onPress: () => download(uri, name) },
    { text: 'Abbrechen', style: 'cancel' },
  ]);
}

export const isAvailableAsync = async () => true;
