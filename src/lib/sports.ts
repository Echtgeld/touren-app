import {
  CarFront, Compass, Dog, Footprints, Kayak, MountainSnow, PersonCycling, PersonRunning,
  PersonSwimming, PersonWalking, Sailboat, Snowflake, TreePine,
  type LucideIcon,
} from 'lucide-react-native';

import { BikeUphill, Hiker, RoadBike } from '@/components/sportIcons';

export const SPORT_ICONS: Record<string, LucideIcon> = {
  walk: PersonWalking,
  hike: Hiker,
  bike: PersonCycling,
  mtb: BikeUphill,
  road: RoadBike,
  run: PersonRunning,
  swim: PersonSwimming,
  kayak: Kayak,
  sail: Sailboat,
  ski: Snowflake,
  alpine: MountainSnow,
  steps: Footprints,
  forest: TreePine,
  dog: Dog,
  compass: Compass,
  car: CarFront,
};

export const iconFor = (key: string | undefined): LucideIcon => SPORT_ICONS[key ?? ''] ?? Footprints;
