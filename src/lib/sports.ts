import {
  Bike, Compass, Dog, Footprints, Kayak, Mountain, MountainSnow, PersonCycling, PersonRunning,
  PersonSwimming, PersonWalking, PersonWalkingStick, Sailboat, Snowflake, TreePine,
  type LucideIcon,
} from 'lucide-react-native';

export const SPORT_ICONS: Record<string, LucideIcon> = {
  walk: PersonWalking,
  hike: PersonWalkingStick,
  bike: PersonCycling,
  mtb: Mountain,
  road: Bike,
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
};

export const iconFor = (key: string | undefined): LucideIcon => SPORT_ICONS[key ?? ''] ?? Footprints;
