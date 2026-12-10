/**
 * How your body moves the forest. This is the file to edit when you want the
 * forest to *feel* different.
 *
 * The connections mirror what MusicSuite's engine does with the same gestures
 * (crates/ms-engine/src/brain.rs), so what you see agrees with what you hear:
 *
 * | You do                     | Sound does (engine)          | Forest does (here)                       |
 * |----------------------------|------------------------------|------------------------------------------|
 * | Move your hands            | —                            | A light follows each hand through the trees |
 * | Raise / lower right hand   | Drone filter opens / closes  | Moonlight opens up, mist thins / thickens |
 * | Raise / lower left hand    | Canopy calls go up / down    | Fireflies drift up / down                |
 * | Move more / less           | Denser, louder forest        | Wind in the trees, more fireflies        |
 * | Walk left ↔ right          | Sound pans with you          | Tree layers slide past (parallax)        |
 * | Enter / leave the room     | Canopy layer fades in / out  | The forest wakes up / falls asleep       |
 * | (engine) beat / bar        | —                            | Fireflies and lights pulse on the beat   |
 * | (engine) canopy cue lands  | Canopy layer in / out        | Leaves glow / go dark                    |
 * | (engine) key change lands  | Root moves                   | Colors shift                             |
 *
 * Two parts, like lakeMapping.ts:
 *  - mapForest() decides WHERE each value should be: sliders + body → targets.
 *    Pure function, tested in forestMapping.test.ts.
 *  - forestGlide decides HOW FAST each value travels there.
 *
 * Latency: hand positions are the fast path, so they glide only ~50 ms (enough
 * to hide the step between 30 fps camera frames). Everything else is mood and
 * can take its time. Note the camera → pixels number in the Stats panel is
 * measured when the frame is submitted, so it does NOT include this glide.
 */
import type { ParamValues } from '../../../shared/ipc'
import type { AudioFeatures } from '../audio/types'
import type { SenseFeatures } from '../musicsuite/senseState'
import type { ParamSpec } from '../params/types'
import type { GlideSpec } from './glide'

export const forestReactivityParams: ParamSpec[] = [
  {
    key: 'forestSmoothness',
    label: 'Smoothness',
    group: 'Reactivity',
    min: 0,
    max: 3,
    step: 0.01,
    default: 1
  },
  {
    // GUESS: you face the projection and the camera sits near it, so the
    // picture should behave like a mirror (raise your right hand, the light on
    // YOUR right moves). Turn off if the camera looks the other way.
    key: 'forestMirror',
    label: 'Mirror camera',
    group: 'Reactivity',
    min: 0,
    max: 1,
    step: 1,
    default: 1,
    options: { Off: 0, On: 1 }
  },
  reactivity('reactHandLight', 'Hands → lights', 1),
  reactivity('reactRightMoon', 'Right hand height → moonlight', 1),
  reactivity('reactLeftFireflies', 'Left hand height → fireflies', 1),
  reactivity('reactEnergyWind', 'Movement → wind & fireflies', 1),
  reactivity('reactWalkParallax', 'Walking → parallax', 1),
  reactivity('reactPresenceWake', 'Presence → forest wakes', 1),
  reactivity('reactBeatPulse', 'Beat → pulse', 0.6),
  reactivity('reactRootColor', 'Key change → color', 1)
]

function reactivity(key: string, label: string, defaultAmount: number): ParamSpec {
  return { key, label, group: 'Reactivity', min: 0, max: 2, step: 0.01, default: defaultAmount }
}

/**
 * Seconds to travel ~90% of the way to a new target, at Smoothness 1.
 * Values not listed (pulse) are used as-is: they already decay on their own.
 */
export const forestGlide: GlideSpec = {
  // Fast path: the lights stick to your hands.
  rightX: { rise: 0.05, fall: 0.05 },
  rightY: { rise: 0.05, fall: 0.05 },
  leftX: { rise: 0.05, fall: 0.05 },
  leftY: { rise: 0.05, fall: 0.05 },
  // A hand light appears quickly and fades out gently when the hand is lost.
  rightOn: { rise: 0.15, fall: 0.8 },
  leftOn: { rise: 0.15, fall: 0.8 },
  // Moonlight follows the right hand like the filter does: responsive but soft.
  moon: { rise: 0.25, fall: 0.5 },
  mist: { rise: 0.8, fall: 0.5 },
  fireflyY: { rise: 0.5, fall: 0.5 },
  // Wind and fireflies pick up quickly when you move and calm down slowly.
  wind: { rise: 0.4, fall: 2.5 },
  fireflies: { rise: 0.4, fall: 2.5 },
  wispSize: { rise: 0.2, fall: 1.0 },
  speed: { rise: 0.3, fall: 1.5 },
  // Walking: the view drifts after you rather than snapping.
  pan: { rise: 0.8, fall: 0.8 },
  // Presence and cues are already debounced / quantized upstream; these are
  // fades. GUESS: ~2 s, about the length of the engine's canopy layer fade.
  wake: { rise: 1.5, fall: 4 },
  canopy: { rise: 2, fall: 3 },
  hue: { rise: 2, fall: 2 }
}

/** Color shift per semitone of key change. The engine walks 0, +5, −2, +3 semitones. */
const HUE_PER_SEMITONE = 0.02

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

export function mapForest(
  base: ParamValues,
  _audio: AudioFeatures,
  sense: SenseFeatures
): ParamValues {
  const mirror = base.forestMirror >= 0.5
  // Camera space → screen space (0..1, y UP, as the shader wants it).
  const screenX = (x: number): number => (mirror ? 1 - x : x)
  const up = (y: number): number => 1 - y

  const { right, left, body } = sense
  const energy = sense.energy * base.reactEnergyWind

  // Presence: 1 when someone's here, sliding toward 0 when the room is empty.
  // With the amount at 0 the forest stays awake all the time.
  const wake = sense.present ? 1 : clamp01(1 - base.reactPresenceWake)

  const p: ParamValues = {
    speed: base.forestSpeed * (1 + energy * 2),
    smoothness: base.forestSmoothness,
    trees: base.forestTrees,
    brightness: base.forestBrightness,

    // The hand lights. Positions only update while a hand is seen, so a lost
    // hand's light fades out where it was instead of sliding to the middle.
    // (SenseState keeps the last position of an unseen hand for exactly this.)
    rightX: screenX(right.x),
    rightY: up(right.y),
    rightOn: right.seen ? base.reactHandLight * wake : 0,
    leftX: screenX(left.x),
    leftY: up(left.y),
    leftOn: left.seen ? base.reactHandLight * wake : 0,
    wispSize: base.forestWispSize * (1 + 0.5 * energy),

    // Right hand height opens the sky the way it opens the drone's filter:
    // hand at chest height (~0.5) leaves the slider value alone.
    moon: right.seen
      ? clamp01(base.forestMoon + base.reactRightMoon * (up(right.y) - 0.5) * 1.2)
      : base.forestMoon,
    mist: right.seen
      ? clamp01(base.forestMist - base.reactRightMoon * (up(right.y) - 0.5) * 0.8)
      : base.forestMist,

    // Left hand height picks the register of the canopy calls; here it lifts the fireflies.
    fireflyY: left.seen
      ? Math.min(0.95, Math.max(0.05, 0.4 + base.reactLeftFireflies * (up(left.y) - 0.4)))
      : 0.4,
    fireflies: (base.forestFireflies + energy * 0.75) * (0.3 + 0.7 * wake),
    wind: 0.15 + energy * 1.1,

    // Walking: near trees slide further than far ones (the shader multiplies per layer).
    pan: body.seen ? (screenX(body.x) - 0.5) * base.reactWalkParallax : 0,

    wake,
    canopy: sense.canopy ? 1 : 0,
    // Not glided: the pulses already rise instantly and decay on their own.
    pulse: base.reactBeatPulse * (0.5 * sense.beatPulse + 0.8 * sense.barPulse),
    hue: base.forestHue + base.reactRootColor * sense.root * HUE_PER_SEMITONE
  }
  return p
}
