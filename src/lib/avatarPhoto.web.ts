import * as DocumentPicker from 'expo-document-picker';

/** Foto wählen, quadratisch zuschneiden und als kleines Bild direkt in den Einstellungen speichern */
export async function pickAvatarPhoto(): Promise<string | null> {
  const res = await DocumentPicker.getDocumentAsync();
  if (res.canceled) return null;
  const img = new window.Image();
  img.src = res.assets[0].uri;
  await img.decode();
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  canvas.getContext('2d')!.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 256, 256);
  return canvas.toDataURL('image/jpeg', 0.8);
}
