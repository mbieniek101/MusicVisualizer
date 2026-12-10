import { forestParams } from '../params/forestParams'
import { createForestScene } from '../render/scenes/forest'
import { forestGlide, forestReactivityParams, mapForest } from '../mapping/forestMapping'
import type { Mode } from './types'

/** A night forest conducted by MusicSuite's body tracking: hand lights, fireflies, wind, mist. */
export const forestMode: Mode = {
  name: 'Forest',
  params: [...forestParams, ...forestReactivityParams],
  createScene: createForestScene,
  createMapper: () => (base, audio, sense) => mapForest(base, audio, sense),
  glide: forestGlide
}
