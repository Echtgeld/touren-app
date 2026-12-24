import { useSyncExternalStore } from 'react';

/**
 * Ansicht im Browser:
 * pc = Seitenleiste und breite Seiten, rahmen = Handy-Ansicht am PC, klein = schmales Fenster (Handy-Ansicht ohne Rahmen)
 */
export type Layout = 'pc' | 'rahmen' | 'klein';

const KEY = 'summit-ansicht';
const narrow = window.matchMedia('(max-width: 760px)');
let phone = localStorage.getItem(KEY) === 'handy';
const listeners = new Set<() => void>();

const current = (): Layout => (narrow.matches ? 'klein' : phone ? 'rahmen' : 'pc');

/** Platz neben dem Handy-Rahmen. React hängt Inhalte für <html> selbst in body ein, deshalb ein eigenes Element. */
export const outside = document.createElement('div');
document.documentElement.appendChild(outside);

export function applyViewMode() {
  const root = document.documentElement;
  root.classList.remove('pc', 'rahmen', 'klein');
  root.classList.add(current());
  listeners.forEach((l) => l());
  // Karten und Seiten messen sich dadurch neu
  window.dispatchEvent(new Event('resize'));
}
narrow.addEventListener('change', applyViewMode);

export function setPhoneView(on: boolean) {
  phone = on;
  localStorage.setItem(KEY, on ? 'handy' : 'pc');
  applyViewMode();
}

export const useLayout = () =>
  useSyncExternalStore((fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, current);
