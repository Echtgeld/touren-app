import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { geoidHeight } from './geoid';
import { copyWaysFromGuide } from './tourWays';
import { addPoints, createTour, deleteTour, finishTour, getPoints, getRecordingState, getTour, RIDE, setLastSport, setRecordingState } from './db';
import { getRecSettings, onLocations, prepareExtras, startExtras, stopExtras } from './recordingExtras';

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
      // Die Hintergrund-Aufzeichnung von expo-location liefert die Höhe über dem GPS-Ellipsoid
      // (ellipsoidalAltitude, siehe EXLocation.m), nicht über dem Meer: im Allgäu rund 47 m zu hoch.
      ele: l.coords.altitude != null ? l.coords.altitude - geoidHeight(l.coords.latitude, l.coords.longitude) : null,
      acc: l.coords.accuracy,
      speed: l.coords.speed,
    })),
    );
    const tour = getTour(state.tourId);
    await onLocations(
      data.locations.map((l) => ({ lat: l.coords.latitude, lon: l.coords.longitude, acc: l.coords.accuracy, t: l.timestamp })),
      tour?.started_at ?? Date.now(),
      tour?.sport === RIDE,
    );
  } catch (e) {
    console.warn('Punkte konnten nicht gespeichert werden', e);
  }
});

async function startUpdates() {
  // Akku-Sparmodus: etwas ungenauer und seltener, hält deutlich länger
  const save = getRecSettings().powerSave;
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: save ? Location.Accuracy.High : Location.Accuracy.BestForNavigation,
    activityType: Location.ActivityType.Fitness,
    distanceInterval: save ? 15 : 5,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'Summit zeichnet auf',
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
  await prepareExtras();
  startExtras();
  await startUpdates();
  return tourId;
}

export async function pauseRecording() {
  const s = getRecordingState();
  if (!s) return;
  setRecordingState({ ...s, paused: true });
  await stopUpdates();
  await stopExtras(true);
}

export async function resumeRecording() {
  const s = getRecordingState();
  if (!s) return;
  setRecordingState({ ...s, paused: false, seg: s.seg + 1 });
  startExtras(true);
  await startUpdates();
}

/** Beendet die Aufzeichnung. Liefert die Tour-ID oder null, wenn sie leer war und verworfen wurde. */
export async function stopRecording(): Promise<number | null> {
  const s = getRecordingState();
  await stopUpdates();
  await stopExtras();
  setRecordingState(null);
  if (!s) return null;
  if (getPoints(s.tourId).length < 2) {
    deleteTour(s.tourId, true);
    return null;
  }
  finishTour(s.tourId, Date.now());
  try {
    copyWaysFromGuide(s.tourId);
  } catch {
    // Wegarten sind nur eine Zugabe
  }
  return s.tourId;
}

/** Falls die App während einer Aufzeichnung beendet wurde: Standortupdates wieder anwerfen. */
export async function restoreRecording() {
  const s = getRecordingState();
  if (s && !s.paused && !(await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK))) {
    await startUpdates();
  }
}
