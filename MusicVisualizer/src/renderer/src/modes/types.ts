import type { ParamValues } from '../../../shared/ipc'
import type { AudioFeatures } from '../audio/types'
import type { SenseFeatures } from '../musicsuite/senseState'
import type { ParamSpec } from '../params/types'
import type { Scene } from '../render/types'
import type { GlideSpec } from '../mapping/glide'

/**
 * A mode is one complete look: a scene that draws, the sliders it exposes,
 * and how audio moves those sliders. Adding a new look means writing a new
 * Mode; the windows don't need to change.
 */
export interface Mode {
  name: string
  /** Every slider this mode shows (scene parameters + reactivity amounts). */
  params: ParamSpec[]
  createScene(gl: WebGL2RenderingContext): Scene
  /**
   * Slider values + audio + MusicSuite (body tracking, beat clock) → where each
   * parameter should be heading. Must return `speed` (the output loop advances
   * time by it). May also return `smoothness`, which then replaces the
   * Smoothness slider's value for the glide. A mode can ignore any input it
   * doesn't use (the lake ignores `sense`).
   */
  map(base: ParamValues, audio: AudioFeatures, sense: SenseFeatures): ParamValues
  /** How quickly each parameter travels to its target (scaled by the Smoothness slider). */
  glide: GlideSpec
}
