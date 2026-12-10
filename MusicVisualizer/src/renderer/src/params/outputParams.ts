/**
 * Parameters for the output window itself, shared by every mode.
 */
import type { ParamSpec } from './types'

export const outputParams: ParamSpec[] = [
  // Render at a fraction of the screen resolution and let the GPU upscale.
  // The main lever if a laptop GPU can't hold 60 fps.
  {
    key: 'renderScale',
    label: 'Render scale',
    group: 'Performance',
    min: 0.25,
    max: 1,
    step: 0.05,
    default: 0.75
  },
  {
    // GUESS: you face the projection and the camera sits near it, so the
    // picture should behave like a mirror (raise your right hand, the thing on
    // YOUR right reacts). Turn off if the camera looks the other way.
    key: 'mirrorCamera',
    label: 'Mirror camera',
    group: 'MusicSuite',
    min: 0,
    max: 1,
    step: 1,
    default: 1,
    options: { Off: 0, On: 1 }
  }
]
