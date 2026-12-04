import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';

export type SportId = 'wandern' | 'rad' | 'mtb' | 'laufen';

export const SPORTS: { id: SportId; label: string; icon: ComponentProps<typeof Ionicons>['name'] }[] = [
  { id: 'wandern', label: 'Wandern', icon: 'walk' },
  { id: 'rad', label: 'Fahrrad', icon: 'bicycle' },
  { id: 'mtb', label: 'Mountainbike', icon: 'trail-sign' },
  { id: 'laufen', label: 'Laufen', icon: 'fitness' },
];

export const sportOf = (id: string) => SPORTS.find((s) => s.id === id) ?? SPORTS[0];
