/**
 * The forest scene's resting values: where the picture sits when nobody is in
 * the room. mapping/forestMapping.ts moves them with your body each frame.
 *
 * Keys start with "forest" so they never collide with the lake's sliders
 * (both modes' values live in the same saved settings).
 */
import type { ParamSpec } from './types'

const scene = (
  key: string,
  label: string,
  min: number,
  max: number,
  step: number,
  def: number
): ParamSpec => ({ key, label, group: 'Scene', min, max, step, default: def })

export const forestParams: ParamSpec[] = [
  scene('forestSpeed', 'Drift speed', 0, 2, 0.01, 0.3),
  scene('forestTrees', 'Tree density', 0.5, 2, 0.01, 1),
  scene('forestMoon', 'Moonlight', 0, 1, 0.01, 0.3),
  scene('forestMist', 'Mist', 0, 1, 0.01, 0.55),
  scene('forestFireflies', 'Fireflies at rest', 0, 1, 0.01, 0.25),
  scene('forestWispSize', 'Hand light size', 0.02, 0.25, 0.005, 0.07),
  scene('forestHue', 'Hue shift', -0.5, 0.5, 0.005, 0),
  scene('forestBrightness', 'Brightness', 0, 2, 0.01, 1)
]
