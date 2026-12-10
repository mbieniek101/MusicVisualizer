/**
 * Turns the stream of MusicSuite messages into "what the room is doing right
 * now", which the render loop reads once per frame.
 *
 *   onMusicSuiteEvent(e) → state.noteEvent(e)          whenever a message arrives
 *   each frame           → state.snapshot(Date.now())   → SenseFeatures for mode.map()
 *
 * Messages arrive at camera rate (~30 per second per address) and frames at the
 * display's rate (60+), so we never draw per message: we keep only the newest
 * value of each thing and read it when drawing. That keeps the cost of a
 * message to a few assignments, and means a burst of messages can never make a
 * frame late.
 *
 * Addresses and argument order follow MusicSuite's docs/PROTOCOL.md:
 *   /sense/hand/left|right, /sense/body/center   t_us x y [conf]
 *   /sense/energy                                t_us value
 *   /sense/presence                              t_us present(0/1)
 *   /clock/beat                                  beat bar bpm
 *   /visual/cue                                  "root" semitones | "layer" n on
 *   /visual/slate                                (no args)
 *   /engine/storm                                value 0..1 (the engine's calm → gale level)
 *
 * Pure logic with no DOM access, so it's tested in senseState.test.ts.
 */
import type { MsEvent, OscArg } from '../../../shared/musicSuite'

/**
 * Below this confidence a landmark is treated as "not seen". Same threshold
 * as MusicSuite's brain (MIN_CONFIDENCE in crates/ms-engine/src/brain.rs), so
 * the picture and the sound agree on when a hand counts.
 */
export const MIN_CONFIDENCE = 0.5

/**
 * A hand or body point we haven't heard about for this long is treated as gone.
 * The pose tracker sends every camera frame (~33 ms apart at 30 fps), so this is
 * about a dozen missed frames. GUESS: short enough that a hand leaving the frame
 * fades promptly, long enough that a couple of dropped frames don't flicker it.
 */
export const POINT_STALE_MS = 400

/**
 * No sense message at all for this long means the sensor process has stopped:
 * we stop trusting the last energy/presence values. Presence is resent every
 * 2 s, so a live sensor never goes this quiet.
 */
export const SENSE_STALE_MS = 5000

/** No /clock/beat for this long means the engine isn't running (or isn't reaching us). */
export const ENGINE_STALE_MS = 5000

/** How quickly the beat / bar pulses die away after the beat lands (time constant, ms). */
export const BEAT_DECAY_MS = 140
export const BAR_DECAY_MS = 320

/**
 * /engine/storm arrives with every energy message (~30 per second). If none
 * has come for this long, the engine isn't computing one and we fall back to
 * our own estimate.
 */
export const STORM_STALE_MS = 500

/** How long the screen stays white after /visual/slate (for lining up video). */
export const SLATE_FLASH_MS = 100

/** One tracked point (a hand, or the middle of your hips), in camera space. */
export interface PointSense {
  /** 0 = left edge of the camera image, 1 = right edge. NOT mirrored. */
  x: number
  /** 0 = top of the camera image, 1 = bottom (camera convention, see PROTOCOL.md). */
  y: number
  /** True if the point was seen recently with enough confidence. */
  seen: boolean
}

export interface SenseFeatures {
  /** Your right and left hands, as MusicSuite labels them. */
  right: PointSense
  left: PointSense
  body: PointSense
  /** Movement 0..1 (fast rise, slow fall, computed by the sensor). 0 when the sensor is silent. */
  energy: number
  /** Someone is in view (debounced by the sensor). False when the sensor is silent. */
  present: boolean
  /** 1 the moment a beat lands, decaying toward 0. Downbeats count as beats too. */
  beatPulse: number
  /** 1 the moment a new bar starts, decaying toward 0 more slowly. */
  barPulse: number
  /** Key, in semitones from the engine's base, as of the last root cue that landed. */
  root: number
  /**
   * Whether the canopy layer (layer 1) is sounding. Follows the engine's cues
   * when the engine is running, so light and sound change on the same bar.
   * Without an engine it falls back to presence, so the sensor alone still works.
   */
  canopy: boolean
  /**
   * The engine's own calm → gale level (0..1), so the pond and the sound share
   * one storm. Null when the engine isn't sending it.
   */
  engineStorm: number | null
  /** True for SLATE_FLASH_MS after /visual/slate. */
  slate: boolean
  /** Sense data arrived recently. */
  senseAlive: boolean
  /** /clock/beat arrived recently. */
  engineAlive: boolean
}

/** What the room looks like before anything has been heard. */
export const IDLE_SENSE: SenseFeatures = {
  right: { x: 0.5, y: 0.5, seen: false },
  left: { x: 0.5, y: 0.5, seen: false },
  body: { x: 0.5, y: 0.5, seen: false },
  energy: 0,
  present: false,
  beatPulse: 0,
  barPulse: 0,
  root: 0,
  canopy: false,
  engineStorm: null,
  slate: false,
  senseAlive: false,
  engineAlive: false
}

/** Latest reading of one point, with when we got it (ms, our clock). */
interface PointRecord {
  x: number
  y: number
  atMs: number
}

const num = (a: OscArg | undefined): number | null =>
  typeof a === 'number' && Number.isFinite(a) ? a : null

/** OSC senders encode true/false as 1/0 ints, but accept real booleans too. */
const flag = (a: OscArg | undefined): boolean | null =>
  typeof a === 'boolean' ? a : typeof a === 'number' ? a !== 0 : null

export class SenseState {
  private right: PointRecord | null = null
  private left: PointRecord | null = null
  private body: PointRecord | null = null
  private energy = 0
  private present = false
  private lastSenseMs = -Infinity
  private lastBeatMs = -Infinity
  private lastBarMs = -Infinity
  private lastBar: number | null = null
  private root = 0
  private canopyCue: boolean | null = null
  private slateMs = -Infinity
  private engineStorm = 0
  private engineStormMs = -Infinity

  /**
   * Call for every MusicSuite message. Uses `receivedMs` (when main got the
   * packet) as "when", not the sensor's capture time, so a clock difference
   * between machines could never make points look stale or fresh.
   */
  noteEvent(e: MsEvent): void {
    const at = e.receivedMs
    const a = e.args
    switch (e.address) {
      case '/sense/hand/right':
        this.lastSenseMs = at
        this.right = this.point(a, at, this.right)
        break
      case '/sense/hand/left':
        this.lastSenseMs = at
        this.left = this.point(a, at, this.left)
        break
      case '/sense/body/center':
        this.lastSenseMs = at
        this.body = this.point(a, at, this.body)
        break
      case '/sense/energy': {
        this.lastSenseMs = at
        const v = num(a[1])
        if (v !== null) this.energy = Math.min(1, Math.max(0, v))
        break
      }
      case '/sense/presence': {
        this.lastSenseMs = at
        const p = flag(a[1])
        if (p !== null) this.present = p
        break
      }
      case '/clock/beat': {
        this.lastBeatMs = at
        // `bar` is beat / beats-per-bar (integer division) in the engine's clock,
        // so it ticks up exactly on each downbeat.
        const bar = num(a[1])
        if (bar !== null) {
          if (this.lastBar !== null && bar !== this.lastBar) this.lastBarMs = at
          this.lastBar = bar
        }
        break
      }
      case '/visual/cue':
        if (a[0] === 'root') {
          const s = num(a[1])
          if (s !== null) this.root = s
        } else if (a[0] === 'layer' && num(a[1]) === 1) {
          const on = flag(a[2])
          if (on !== null) this.canopyCue = on
        }
        break
      case '/visual/slate':
        this.slateMs = at
        break
      case '/engine/storm': {
        const v = num(a[0])
        if (v !== null) {
          this.engineStorm = Math.min(1, Math.max(0, v))
          this.engineStormMs = at
        }
        break
      }
    }
  }

  /** A new reading for one point, or the old one if this message is unusable. */
  private point(a: OscArg[], at: number, old: PointRecord | null): PointRecord | null {
    const x = num(a[1])
    const y = num(a[2])
    // Confidence is optional in the protocol; missing means "trust it".
    const conf = num(a[3]) ?? 1
    if (x === null || y === null) return old
    // A low-confidence reading means "I can't really see it": don't move the
    // point somewhere wrong, just mark it unseen (keeping where it last was, so
    // its light fades out in place). It comes back with the next good reading.
    if (conf < MIN_CONFIDENCE) return old && { ...old, atMs: -Infinity }
    return { x, y, atMs: at }
  }

  private pointSense(r: PointRecord | null, nowMs: number, alive: boolean): PointSense {
    if (!r) return { x: 0.5, y: 0.5, seen: false }
    return { x: r.x, y: r.y, seen: alive && nowMs - r.atMs <= POINT_STALE_MS }
  }

  /** Everything the visuals need, as of `nowMs` (Date.now()). Cheap: call it every frame. */
  snapshot(nowMs: number): SenseFeatures {
    const senseAlive = nowMs - this.lastSenseMs <= SENSE_STALE_MS
    const engineAlive = nowMs - this.lastBeatMs <= ENGINE_STALE_MS
    const present = senseAlive && this.present
    return {
      right: this.pointSense(this.right, nowMs, senseAlive),
      left: this.pointSense(this.left, nowMs, senseAlive),
      body: this.pointSense(this.body, nowMs, senseAlive),
      energy: senseAlive ? this.energy : 0,
      present,
      beatPulse: pulse(nowMs - this.lastBeatMs, BEAT_DECAY_MS),
      barPulse: pulse(nowMs - this.lastBarMs, BAR_DECAY_MS),
      root: this.root,
      canopy: engineAlive && this.canopyCue !== null ? this.canopyCue : present,
      engineStorm: nowMs - this.engineStormMs <= STORM_STALE_MS ? this.engineStorm : null,
      slate: nowMs - this.slateMs < SLATE_FLASH_MS,
      senseAlive,
      engineAlive
    }
  }
}

/** 1 at age 0, decaying exponentially; 0 for anything that never happened. */
function pulse(ageMs: number, decayMs: number): number {
  if (!Number.isFinite(ageMs)) return 0
  // A tiny negative age (main's and our Date.now() read a millisecond apart) counts as "just now".
  return Math.exp(-Math.max(0, ageMs) / decayMs)
}
