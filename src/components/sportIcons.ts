import { createLucideIcon } from 'lucide-react-native';

/** Eigene Symbole im Stil von Lucide (24 × 24, Linien) */

/** Wandern: Person mit Rucksack */
export const Hiker = createLucideIcon('hiker', [
  ['path', { d: 'm17 21-1.774-4.119a2 2 0 0 0-.694-.85l-2.275-1.584a2 2 0 0 1-.74-2.317L13 8', key: 'bein-vorn' }],
  ['path', { d: 'm6 21 2.429-1.62a2 2 0 0 0 .788-1.031l.442-1.325', key: 'bein-hinten' }],
  ['path', { d: 'M12 8h1.559a2 2 0 0 1 1.897 1.367l.282.847a2 2 0 0 0 1.003 1.156L18 12', key: 'arm' }],
  ['path', { d: 'M9.6 7H7.2a2.2 2.2 0 0 0-2.2 2.2v3.3a1.5 1.5 0 0 0 1.5 1.5h1.9z', key: 'rucksack' }],
  ['path', { d: 'M7.4 9.4v2.2', key: 'rucksack-innen' }],
  ['circle', { cx: '14', cy: '4', r: '1', fill: 'currentColor', key: 'kopf' }],
]);

/** Mountainbike: Fahrrad auf einer leichten Steigung (Lucide „person-cycling“, um 15° gedreht) */
export const BikeUphill = createLucideIcon('bike-uphill', [
  ['path', { d: 'M12.42 13.9l-.55-2.06a1.6 1.6 0 0 0-.75-.97l-1.97-1.13a.4.4 0 0 1-.12-.59l1.92-2.45a.4.4 0 0 1 .58-.05l1.21 1.06a1.6 1.6 0 0 0 1.47.34l.72-.19', key: 'rahmen' }],
  ['circle', { cx: '12.93', cy: '3.42', r: '1', fill: 'currentColor', key: 'kopf' }],
  ['circle', { cx: '17.45', cy: '12.56', r: '2.8', key: 'rad-vorn' }],
  ['circle', { cx: '7.4', cy: '15.25', r: '2.8', key: 'rad-hinten' }],
  ['path', { d: 'M2 21.5 22 16.1', key: 'steigung' }],
]);

/** Rennrad: Rad mit Rennlenker, ohne Fahrer (Lucide „bike“ ist dasselbe Bild wie „person-cycling“) */
export const RoadBike = createLucideIcon('road-bike', [
  ['circle', { cx: '5.5', cy: '16.5', r: '3.5', key: 'rad-hinten' }],
  ['circle', { cx: '18.5', cy: '16.5', r: '3.5', key: 'rad-vorn' }],
  ['path', { d: 'M5.5 16.5 8.7 9.5h7.5l-4.7 7z', key: 'rahmen' }],
  ['path', { d: 'M11.5 16.5 8 6.5M6.5 6.5h3.2', key: 'sattel' }],
  ['path', { d: 'M18.5 16.5 15.3 6h2.7a1.6 1.6 0 0 1 0 3.2', key: 'lenker' }],
]);
