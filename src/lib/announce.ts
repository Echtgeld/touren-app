import * as Notifications from 'expo-notifications';
import * as Speech from 'expo-speech';

/**
 * Ein Ereignis unterwegs ansagen und im Display zeigen, auch bei gesperrtem iPhone.
 * `shown`: nur, wenn sich eine Einheit anders schreibt als spricht (1.865 m statt 1865 Meter).
 * `id`: Eine neue Mitteilung ersetzt die vorige, z. B. bei jeder Abzweigung.
 */
export async function announce(voice: boolean, show: boolean, text: string, shown = text, id?: string) {
  if (voice) Speech.speak(text, { language: 'de-DE', useApplicationAudioSession: false });
  if (!show) return;
  try {
    // Der Ton käme mitten in die Ansage
    await Notifications.scheduleNotificationAsync({ identifier: id, content: { title: shown, sound: !voice }, trigger: null });
  } catch {
    // keine Erlaubnis für Mitteilungen
  }
}
