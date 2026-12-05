import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { addPoints, createTour, deleteTour, finishTour, getPoints, getRecordingState, setLastSport, setRecordingState } from './db';

export const LOCATION_TASK = 'touren-aufzeichnung';

// Muss auf oberster Ebene definiert sein, damit iOS die App im Hintergrund damit wecken kann.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error || !data) return;
  try {
    const state = getRecordingState();
    if (!state || state.paused) return;
    addPoints(
    state.tourId,
    state.seg,
    data.locations.map((l) => ({
      t: l.timestamp,
      lat: l.coords.latitude,
      lon: l.coords.longitude,
      ele: l.coords.altitude,
      acc: l.coords.accuracy,
      speed: l.coords.speed,
    })),
    );
  } catch (e) {
    console.warn('Punkte konnten nicht gespeichert werden', e);
  }
});

async function startUpdates() {
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: Location.Accuracy.BestForNavigation,
    activityType: Location.ActivityType.Fitness,
    distanceInterval: 5,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'Touren zeichnet auf',
      notificationBody: 'Deine Tour wird aufgezeichnet.',
    },
  });
}

async function stopUpdates() {
  if (await TaskManager.isTaskRegisteredAsync(LOCATION_TASK)) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
}

/** Fragt Standortrechte an. Liefert 'always', 'foreground' oder 'denied'. */
export async function ensurePermissions(): Promise<'always' | 'foreground' | 'denied'> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return 'denied';
  const bg = await Location.requestBackgroundPermissionsAsync();
  return bg.status === 'granted' ? 'always' : 'foreground';
}

export async function startRecording(sport: string) {
  setLastSport(sport);
  const tourId = createTour(sport, Date.now());
  setRecordingState({ tourId, seg: 0, paused: false });
  await startUpdates();
  return tourId;
}

export async function pauseRecording() {
  const s = getRecordingState();
  if (!s) return;
  setRecordingState({ ...s, paused: true });
  await stopUpdates();
}

export async function resumeRecording() {
  const s = getRecordingState();
  if (!s) return;
  setRecordingState({ ...s, paused: false, seg: s.seg + 1 });
  await startUpdates();
}

/** Beendet die Aufzeichnung. Liefert die Tour-ID oder null, wenn sie leer war und verworfen wurde. */
export async function stopRecording(): Promise<number | null> {
  const s = getRecordingState();
  await stopUpdates();
  setRecordingState(null);
  if (!s) return null;
  if (getPoints(s.tourId).length < 2) {
    deleteTour(s.tourId);
    return null;
  }
  finishTour(s.tourId, Date.now());
  return s.tourId;
}

/** Falls die App während einer Aufzeichnung beendet wurde: Standortupdates wieder anwerfen. */
export async function restoreRecording() {
  const s = getRecordingState();
  if (s && !s.paused && !(await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK))) {
    await startUpdates();
  }
}
