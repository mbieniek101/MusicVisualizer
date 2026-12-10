/**
 * Weather for the ink pond: one number, `storm`, that runs from a still pond
 * (0) to a raging gale (1), plus the faster things riding on top of it.
 *
 *   playing momentum ──┐
 *   body movement ─────┼─▶ drive ──▶ storm (builds over seconds, calms over seconds)
 *   hand speed ────────┤                │
 *   Storm slider ──────┘                ▼
 *   /engine/storm ───────────────────▶ max ──▶ storm the pond shows
 *
 * When MusicSuite's engine sends /engine/storm, that is the body-movement
 * storm (the engine computes it from the same energy with the same curve), so
 * the pond and the sound swell and calm together. Our own estimate from
 * /sense/energy is only the fallback for when the engine isn't running.
 *   attack surges + hand flicks ──▶ gust (instant shove, coasts down in ~1 s)
 *   hand positions ──▶ hand velocity  (your hands drag the ink)
 *   storm ──▶ drift  (how far the wind has carried the surface; never jumps)
 *
 * Why one number? A gale is many things at once: faster flow, deeper
 * turbulence, finer detail, wind streaks, chop. If each followed its own
 * input, the pond would get choppy without getting windy, or windy without
 * speeding up. Driving them all from `storm` makes the calm → gale → calm
 * journey read as one piece of weather, and the way back to stillness is the
 * same smooth curve as the way up.
 *
 * Stateful (it remembers the storm and your hands between frames), but has no
 * DOM access, so it's tested in weather.test.ts by feeding it frames.
 */
import type { ParamValues } from '../../../shared/ipc'
import type { AudioFeatures } from '../audio/types'
import type { PointSense, SenseFeatures } from '../musicsuite/senseState'

/** What the pond's weather is doing this frame. */
export interface Weather {
  /** 0 = glassy still pond, 1 = full gale. */
  storm: number
  /** What the storm is heading toward right now (0..1), before the build/calm time. For the meters. */
  drive: number
  /** 0..1 short shoves: pick attacks and fast hand flicks. Coasts down in about a second. */
  gust: number
  /**
   * How far the wind has carried the surface so far, in noise units. Grows
   * faster in a gale and almost stops in a calm. Accumulated (never computed
   * from storm × time), so changing the storm never makes the picture jump.
   */
  drift: number
  /** Hands in screen space (0..1, y up, mirrored if set) with velocity in screen heights per second. */
  right: HandMotion
  left: HandMotion
}

export interface HandMotion {
  x: number
  y: number
  vx: number
  vy: number
  /** 1 while the hand is seen, else 0. */
  on: number
}

/** A hand moving this fast (screen heights per second) counts as "flat out" for the storm. */
const FAST_HAND = 1.6
/** A hand moving faster than this starts a gust (a flick or a sweep). */
const FLICK_SPEED = 2.2
/** Velocity smoothing (seconds). Hand positions arrive ~30 times a second; this hides the steps. */
const VELOCITY_SMOOTHING = 0.08
/** How long hand speed keeps feeding the storm after you stop (seconds): a sweep, not a twitch. */
const HAND_ACTIVITY_MEMORY = 1.2
/** Gusts coast down with this time constant (seconds). */
const GUST_FRICTION = 0.5
/**
 * How far the wind carries the surface per second at calm and in a full
 * gale (noise units). A trace of drift at calm keeps the pond alive.
 */
const DRIFT_CALM = 0.01
const DRIFT_GALE = 0.9

/** Combine 0..1 sources so any one can raise the drive, and several together raise it further, never past 1. */
function either(...values: number[]): number {
  return 1 - values.reduce((acc, v) => acc * (1 - clamp01(v)), 1)
}

export class PondWeather {
  private storm = 0
  private gust = 0
  private drift = 0
  private handActivity = 0
  private readonly hands = { right: new HandTracker(), left: new HandTracker() }

  /**
   * Advance one frame.
   * @param base  slider values (reactivity amounts, build/calm times, the Storm slider, mirror)
   * @param dt    seconds since the last frame
   */
  update(base: ParamValues, audio: AudioFeatures, sense: SenseFeatures, dt: number): Weather {
    const mirror = (base.mirrorCamera ?? 1) >= 0.5
    const right = this.hands.right.update(sense.right, mirror, dt)
    const left = this.hands.left.update(sense.left, mirror, dt)

    // ---- what is pushing the weather right now --------------------------------
    const bodyAmount = base.reactBodyStorm ?? 1
    const handSpeed = Math.max(speed(right), speed(left))
    // Hand speed is spiky (you sweep, then pause), so hold onto it for a moment:
    // it jumps up with the hand and leaks away over HAND_ACTIVITY_MEMORY.
    const handNow = clamp01(handSpeed / FAST_HAND)
    this.handActivity =
      handNow > this.handActivity
        ? handNow
        : this.handActivity * Math.exp(-dt / HAND_ACTIVITY_MEMORY)

    // The engine's storm, if it's sending one, replaces our own body-energy term.
    const engineStorm = sense.engineStorm
    const drive = either(
      audio.momentum * (base.reactMomentum ?? 1),
      engineStorm === null ? sense.energy * bodyAmount : 0,
      this.handActivity * bodyAmount * 0.85,
      base.stormManual ?? 0
    )

    // ---- the storm itself: builds over stormBuild s, calms over stormCalm s ----
    // Both sliders are "seconds to get ~90% of the way", hence the / 2.3
    // (an exponential reaches 90% after 2.3 time constants).
    const goingUp = drive > this.storm
    const seconds = goingUp ? (base.stormBuild ?? 2) : (base.stormCalm ?? 4)
    const tau = Math.max(0.05, seconds / 2.3)
    this.storm += (drive - this.storm) * (1 - Math.exp(-dt / tau))

    // ---- gusts: shoves that don't wait for the storm --------------------------
    this.gust *= Math.exp(-dt / GUST_FRICTION)
    const flick = clamp01((handSpeed - FLICK_SPEED) / FLICK_SPEED) * bodyAmount
    this.gust = either(this.gust, audio.surge * (base.reactSurge ?? 1) * 0.6, flick)

    // Shown storm: ours, or the engine's if that's stormier. The engine's
    // value is already eased on its side, so it's used as-is.
    const storm =
      engineStorm === null
        ? this.storm
        : Math.max(this.storm, engineStorm * Math.min(1, bodyAmount))

    // ---- wind drift: integrate speed, so the picture never jumps --------------
    const windSpeed = DRIFT_CALM + (DRIFT_GALE - DRIFT_CALM) * storm * storm
    this.drift += dt * (windSpeed + 0.5 * this.gust)

    return { storm, drive, gust: this.gust, drift: this.drift, right, left }
  }
}

function speed(h: HandMotion): number {
  return Math.hypot(h.vx, h.vy)
}

/** Follows one hand and estimates how fast it's moving. */
class HandTracker {
  private x = 0.5
  private y = 0.5
  private vx = 0
  private vy = 0
  private wasSeen = false

  update(p: PointSense, mirror: boolean, dt: number): HandMotion {
    if (!p.seen) {
      // Lost: the ink it was dragging settles (velocity eases to 0 where it was).
      const k = Math.exp(-dt / 0.3)
      this.vx *= k
      this.vy *= k
      this.wasSeen = false
      return { x: this.x, y: this.y, vx: this.vx, vy: this.vy, on: 0 }
    }
    const x = mirror ? 1 - p.x : p.x
    const y = 1 - p.y // camera y points down; screen y points up
    if (this.wasSeen && dt > 0) {
      // Positions arrive ~30 times a second but frames ~60+, so many frames see
      // no change and the next sees a jump. Smoothing the raw velocity over
      // ~80 ms turns that into a steady estimate.
      const k = 1 - Math.exp(-dt / VELOCITY_SMOOTHING)
      this.vx += ((x - this.x) / dt - this.vx) * k
      this.vy += ((y - this.y) / dt - this.vy) * k
    } else {
      // Just (re)appeared: don't count the jump from where it was last seen as movement.
      this.vx = 0
      this.vy = 0
    }
    this.x = x
    this.y = y
    this.wasSeen = true
    return { x, y, vx: this.vx, vy: this.vy, on: 1 }
  }
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v))
}
