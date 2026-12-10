/**
 * How audio moves the lake. This is the file to edit when you want the
 * visuals to *feel* different.
 *
 * Two parts:
 *  - mapLake() decides WHERE each parameter should be for the current sound:
 *    slider values (where the visuals rest) + audio features → targets.
 *    It's a pure function: same inputs, same output, easy to test.
 *  - lakeGlide decides HOW FAST each parameter travels to that target, so
 *    changes flow in rather than snap (see glide.ts).
 *
 * Three layers of response, from quickest to slowest:
 *  1. the sound right now: loudness, lows, tone, the glow of each attack
 *  2. surge and gusts: each attack (or a fast flick of your hand) shoves the
 *     pond forward and it coasts, with fast runs stacking into a big push
 *  3. the storm (weather.ts): playing momentum and your body's movement build
 *     the pond from glassy calm into a wind-driven gale over a couple of
 *     seconds, and it settles back to stillness over a few more once you stop.
 *     The storm drives speed, turbulence, fine detail, wind streaks and chop
 *     together, so it reads as one piece of weather.
 *
 * Your hands, when MusicSuite is tracking them, drag through the ink where
 * they are: move a hand and the surface is pulled along behind it, then
 * settles when you stop.
 *
 * And one gesture that follows your fretting hand directly: bending a string
 * winds a whirlpool into the middle of the pond (bend up one way, down the
 * other), and slides the colors along the palette. Vibrato makes it wobble.
 *
 * None of these gestures move the frame. They move the liquid, and its depths
 * answer at different speeds: the surface follows your hand, the deep currents
 * catch up and settle later (twist vs twistDeep below, and the layered stirring
 * in lake.frag.glsl). That lag is what makes it feel loose, like water.
 *
 * Each connection has an "amount" slider (the Reactivity folder) so you can
 * dial it in while playing. Amount 0 turns that connection off.
 */
import type { ParamValues } from '../../../shared/ipc'
import type { AudioFeatures } from '../audio/types'
import type { ParamSpec } from '../params/types'
import { smoothnessParam, type GlideSpec } from './glide'
import type { Weather } from './weather'

export const lakeReactivityParams: ParamSpec[] = [
  smoothnessParam,
  reactivity('reactMomentum', 'Playing momentum → storm', 1),
  reactivity('reactBodyStorm', 'Body motion → storm', 1),
  reactivity('reactHandStir', 'Hands → stir the ink', 1),
  reactivity('reactSurge', 'Attack → surge', 1),
  reactivity('reactBendSwirl', 'Bend → whirlpool', 1),
  reactivity('reactBendColor', 'Bend → color slide', 0.6),
  reactivity('reactLevelCoverage', 'Loudness → coverage', 0.9),
  reactivity('reactOnsetFlash', 'Attack → glow', 0.6),
  reactivity('reactBrightnessHue', 'Tone → color', 0.6),
  reactivity('reactLevelSpeed', 'Loudness → flow', 0.5),
  reactivity('reactLowWarp', 'Lows → warp', 0.4),
  reactivity('reactSurgeSwell', 'Surge → swell', 0.6)
]

/** The Weather folder: how the storm behaves, plus a manual Storm slider to try it without moving. */
export const lakeWeatherParams: ParamSpec[] = [
  weather('stormManual', 'Storm', 0, 1, 0.01, 0),
  weather('galeStrength', 'Gale strength', 0, 1.5, 0.01, 1),
  weather('stormBuild', 'Builds over (s)', 0.3, 8, 0.1, 2.5),
  weather('stormCalm', 'Calms over (s)', 0.5, 15, 0.1, 5)
]

/**
 * Seconds for each parameter to travel ~90% of the way to a new target, at
 * Smoothness 1. "rise" applies when the value goes up, "fall" when it goes down.
 * The storm shortens all of these (see the end of mapLake): a gale snaps
 * around, a calm pond moves like syrup.
 */
export const lakeGlide: GlideSpec = {
  // Coverage works backwards: a LOWER black level means more of the frame is lit.
  // So "fall" is new sound spreading color in (quick), and "rise" is the color
  // drying back out to black afterwards (slower).
  blackLevel: { rise: 1.2, fall: 0.2 },
  // A pick attack flares in almost instantly, then fades over about half a second.
  brightness: { rise: 0.08, fall: 0.6 },
  // Speed has to react fast for a surge to feel like a shove; it coasts down after.
  speed: { rise: 0.12, fall: 1.2 },
  // Color shifts like pigments mixing.
  hue: { rise: 0.8, fall: 0.8 },
  colorSpread: { rise: 0.6, fall: 1.5 },
  // The whirlpool's surface follows your finger, with just enough lag that it
  // feels dragged through water rather than locked to the pitch; vibrato still
  // ripples through. The deep currents take much longer to get going and longer
  // still to stop, so when you release a bend the surface unwinds first and the
  // depths drift back after it. (When a note ends, the bend tracker relaxes the
  // bend back to 0 gently too.)
  twist: { rise: 0.25, fall: 0.25 },
  twistDeep: { rise: 1.2, fall: 2.0 },
  // Warp stirs the whole liquid: quick enough to feel, slow enough not to jolt.
  warp: { rise: 0.4, fall: 1.4 },
  // A swell wells up quickly and spreads back out slowly, like a wave settling.
  swell: { rise: 0.3, fall: 1.6 },
  // The storm's own looks. The storm value is already eased (weather.ts); these
  // only round off the corners. Fine detail and chop die down a little faster
  // than the streaks, so on the way back to calm the surface smooths out first
  // and the long wind streaks relax last, like a real pond after a gust.
  detail: { rise: 0.5, fall: 1.5 },
  stretch: { rise: 0.8, fall: 2.5 },
  chop: { rise: 0.3, fall: 1.5 },
  // Hands: positions follow closely (fast path). The drag fades in fast and
  // settles slowly, so the ink keeps flowing a moment after your hand stops.
  handRX: { rise: 0.05, fall: 0.05 },
  handRY: { rise: 0.05, fall: 0.05 },
  handLX: { rise: 0.05, fall: 0.05 },
  handLY: { rise: 0.05, fall: 0.05 },
  handRVX: { rise: 0.1, fall: 0.1 },
  handRVY: { rise: 0.1, fall: 0.1 },
  handLVX: { rise: 0.1, fall: 0.1 },
  handLVY: { rise: 0.1, fall: 0.1 },
  handROn: { rise: 0.15, fall: 0.8 },
  handLOn: { rise: 0.15, fall: 0.8 }
}

function reactivity(key: string, label: string, defaultAmount: number): ParamSpec {
  return { key, label, group: 'Reactivity', min: 0, max: 2, step: 0.01, default: defaultAmount }
}

function weather(
  key: string,
  label: string,
  min: number,
  max: number,
  step: number,
  def: number
): ParamSpec {
  return { key, label, group: 'Weather', min, max, step, default: def }
}

/** A still pond with no hands in it: what mapLake sees when nothing is happening. */
export const CALM_WEATHER: Weather = {
  storm: 0,
  drive: 0,
  gust: 0,
  drift: 0,
  right: { x: 0.5, y: 0.5, vx: 0, vy: 0, on: 0 },
  left: { x: 0.5, y: 0.5, vx: 0, vy: 0, on: 0 }
}

export function mapLake(
  base: ParamValues,
  audio: AudioFeatures,
  weather: Weather = CALM_WEATHER
): ParamValues {
  const p = { ...base }

  // The storm, scaled by Gale strength. Up to 1.5 with the slider maxed.
  const storm = weather.storm * base.galeStrength
  // Many of the gale's looks use storm² so the first part of the range stays
  // calm: a little movement ruffles the pond, it takes real movement to whip it up.
  const storm2 = storm * storm
  const gust = weather.gust
  const surge = audio.surge * base.reactSurge

  // Flow. Loudness speeds it up, each attack shoves it forward and it coasts,
  // gusts shove it too, and the storm raises the cruising speed. The output
  // window accumulates time (time += dt × speed), so even a big shove never
  // makes the picture jump; it just slides further.
  p.speed =
    base.speed +
    base.reactLevelSpeed * audio.level * 0.8 +
    surge * 1.6 +
    gust * 1.0 +
    storm * 0.4 +
    storm2 * 1.2

  // Coverage. Loudness lowers the waterline so more of the frame lights up, and
  // a storm churns up more ink from below.
  p.blackLevel = Math.max(
    0,
    base.blackLevel - base.reactLevelCoverage * audio.level * 0.18 - storm * 0.1
  )

  // Turbulence. Low strings stir the liquid, surges churn it, the storm
  // folds it over and over.
  p.warp =
    base.warp + base.reactLowWarp * audio.low * 1.5 + surge * 0.6 + storm * 1.2 + storm2 * 2.8

  // Fine detail: a calm pond is smooth and soft-edged; a gale breaks it into
  // small, sharp ripples. Fractional, so it fades in instead of popping.
  p.detail = Math.min(8, base.octaves + storm * 1.5)

  // Wind streaks: the gale drags the ink out into long streaks along the wind.
  p.stretch = Math.min(1.5, storm2 * 1.2 + gust * 0.3)
  // Chop: small fast waves with bright crests riding on top.
  p.chop = Math.min(1.5, storm2 + gust * 0.5)
  // How far the wind has carried the surface (not glided: it's already smooth).
  p.drift = weather.drift

  // Color. Bright tone (bridge pickup, treble) swings the palette one way, dark tone
  // the other (brightness sits near 0.5 for a typical guitar). The storm spreads the
  // palette wider, so a gale brings out more colors at once.
  // Bending slides the colors along the palette as the pitch moves.
  p.hue =
    base.hue +
    base.reactBrightnessHue * (audio.brightness - 0.5) * 0.4 +
    base.reactBendColor * audio.bend * 0.12
  p.colorSpread = base.colorSpread * (1 + storm * 0.5)

  // Each pick attack flares the colors brighter, and the storm lifts the whole picture.
  p.brightness = base.brightness * (1 + base.reactOnsetFlash * audio.onset * 0.6 + storm * 0.15)

  // Bends wind a whirlpool into the middle of the pond. A whole-step bend twists
  // the center about 1.6 radians (a quarter turn); bending down twists the other way.
  // Both depths aim for the same twist; they only differ in how fast they get
  // there (see lakeGlide).
  p.twist = base.twist + base.reactBendSwirl * audio.bend * 1.6
  p.twistDeep = p.twist

  // Surges and gusts push the deep currents outward from the middle, so a fast
  // run wells up through the pond. Only the liquid moves; the view stays put.
  p.swell = Math.min(0.5, base.reactSurgeSwell * surge * 0.25 + gust * 0.12)

  // Hands drag the ink. Velocity is in screen heights per second; the shader
  // turns it into how far the ink is pulled.
  const stir = base.reactHandStir
  p.handRX = weather.right.x
  p.handRY = weather.right.y
  p.handRVX = weather.right.vx * stir
  p.handRVY = weather.right.vy * stir
  p.handROn = weather.right.on * Math.min(1, stir)
  p.handLX = weather.left.x
  p.handLY = weather.left.y
  p.handLVX = weather.left.vx * stir
  p.handLVY = weather.left.vy * stir
  p.handLOn = weather.left.on * Math.min(1, stir)

  // Responsiveness. The stormier, the shorter every glide time: a calm pond
  // paints slowly, a gale snaps around. The output loop reads this value in
  // place of the Smoothness slider.
  p.smoothness = base.smoothness * (1 - 0.6 * Math.min(1, storm))

  return p
}
