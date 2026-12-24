import type { GestureResponderEvent } from 'react-native';

/**
 * Stelle eines Tipps innerhalb des angetippten Pressable. Im Browser liefert onPress einen gewöhnlichen
 * Mausklick ohne locationX, dort wird die Stelle aus der Lage des Elements berechnet.
 */
export function pressPoint(e: GestureResponderEvent): { x: number; y: number } {
  const { locationX, locationY } = e.nativeEvent;
  if (locationX != null) return { x: locationX, y: locationY };
  const click = e.nativeEvent as unknown as { clientX: number; clientY: number };
  const box = (e.currentTarget as unknown as Element).getBoundingClientRect();
  return { x: click.clientX - box.left, y: click.clientY - box.top };
}
