import type { TourPhoto } from './photos';

/** Der Browser kommt nicht an die Fotos-App, die Karte „Fotos von unterwegs“ ist am PC ausgeblendet. */
export function useTourPhotos(_start: number | null, _end: number | null) {
  return { photos: [] as TourPhoto[], status: 'idle' as const, load: async (_ask: boolean) => {} };
}
