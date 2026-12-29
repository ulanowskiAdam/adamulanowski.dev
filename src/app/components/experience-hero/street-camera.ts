import type { IndustryId } from './configurator.store';

export type StreetView = IndustryId | null;
export type Storefronts = Record<IndustryId, [number, number, number]>;
export interface Pose {
  x: number;
  y: number;
  z: number;
  distance: number;
  yaw: number;
  pitch: number;
}

// The original Blender shot has a 47 mm lens and 36 mm horizontal sensor.
// Back away slightly from each portrait to include both the sign and the pavement.
export const overview: Pose = { x: 0, y: 1.65, z: 0, distance: 32, yaw: 8, pitch: 12 };
export const focalLength = 47;

export function destination(id: StreetView, shops: Storefronts): Pose {
  if (!id) return overview;
  const [x, z, turn] = shops[id];
  return {
    x: x + 0.14,
    y: 1.66,
    z: z + 0.1,
    distance: 12.35,
    yaw: (turn * 180) / Math.PI + 10,
    pitch: 11,
  };
}

// Slide along the street on direct switches. Pull out a little in the middle so
// the two stores share the frame. Every new flight starts at the displayed pose.
export function travel(from: Pose, to: Pose, progress: number): Pose {
  if (progress <= 0) return from;
  if (progress >= 1) return to;
  const t = progress * progress * (3 - 2 * progress);
  const arc = 4 * t * (1 - t);
  const lift =
    Math.abs(to.x - from.x) * arc * Math.max(0, 1 - Math.abs(to.distance - from.distance) / 18);
  const lerp = (a: number, b: number) => a + (b - a) * t;
  return {
    x: lerp(from.x, to.x),
    y: lerp(from.y, to.y),
    z: lerp(from.z, to.z),
    distance: Math.exp(lerp(Math.log(from.distance), Math.log(to.distance))) + 0.63 * lift,
    yaw: lerp(from.yaw, to.yaw),
    pitch: lerp(from.pitch, to.pitch) + 2.4 * arc,
  };
}
