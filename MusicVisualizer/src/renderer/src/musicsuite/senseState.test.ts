import { describe, expect, it } from 'vitest'
import {
  ENGINE_STALE_MS,
  POINT_STALE_MS,
  SENSE_STALE_MS,
  SLATE_FLASH_MS,
  STORM_STALE_MS,
  SenseState
} from './senseState'
import type { MsEvent, OscArg } from '../../../shared/musicSuite'

const ev = (address: string, args: OscArg[], receivedMs: number): MsEvent => ({
  address,
  args,
  receivedMs
})
/** A sense message as pose.py sends it: t_us first. */
const sense = (address: string, rest: OscArg[], atMs: number): MsEvent =>
  ev(address, [atMs * 1000, ...rest], atMs)

describe('SenseState', () => {
  it('starts idle: nothing seen, no pulses, canopy off', () => {
    const s = new SenseState().snapshot(1_000_000)
    expect(s.right.seen).toBe(false)
    expect(s.left.seen).toBe(false)
    expect(s.energy).toBe(0)
    expect(s.present).toBe(false)
    expect(s.beatPulse).toBe(0)
    expect(s.barPulse).toBe(0)
    expect(s.canopy).toBe(false)
    expect(s.slate).toBe(false)
  })

  it('keeps the newest hand position and forgets it once stale', () => {
    const st = new SenseState()
    st.noteEvent(sense('/sense/hand/right', [0.2, 0.3, 0.9], 1000))
    st.noteEvent(sense('/sense/hand/right', [0.25, 0.35, 0.9], 1033))
    const now = st.snapshot(1040)
    expect(now.right).toEqual({ x: 0.25, y: 0.35, seen: true })
    expect(now.left.seen).toBe(false)
    const later = st.snapshot(1033 + POINT_STALE_MS + 1)
    // Unseen, but still remembers where it was (so its light fades out in place).
    expect(later.right).toEqual({ x: 0.25, y: 0.35, seen: false })
  })

  it('treats low confidence as unseen without moving the point', () => {
    const st = new SenseState()
    st.noteEvent(sense('/sense/hand/left', [0.6, 0.4, 0.9], 1000))
    st.noteEvent(sense('/sense/hand/left', [0.0, 0.0, 0.2], 1010))
    expect(st.snapshot(1020).left).toEqual({ x: 0.6, y: 0.4, seen: false })
    // Confidence is optional: missing means trusted.
    st.noteEvent(sense('/sense/hand/left', [0.7, 0.5], 1030))
    expect(st.snapshot(1040).left).toEqual({ x: 0.7, y: 0.5, seen: true })
  })

  it('reads energy and presence, and drops them when the sensor goes quiet', () => {
    const st = new SenseState()
    st.noteEvent(sense('/sense/energy', [0.7], 1000))
    st.noteEvent(sense('/sense/presence', [1], 1000))
    let s = st.snapshot(1100)
    expect(s.energy).toBeCloseTo(0.7)
    expect(s.present).toBe(true)
    expect(s.senseAlive).toBe(true)
    s = st.snapshot(1000 + SENSE_STALE_MS + 1)
    expect(s.energy).toBe(0)
    expect(s.present).toBe(false)
    expect(s.senseAlive).toBe(false)
  })

  it('clamps energy to 0..1 and ignores malformed messages', () => {
    const st = new SenseState()
    st.noteEvent(sense('/sense/energy', [3], 1000))
    expect(st.snapshot(1000).energy).toBe(1)
    st.noteEvent(sense('/sense/energy', ['loud'], 1001))
    st.noteEvent(sense('/sense/hand/right', [null, 0.5], 1001))
    expect(st.snapshot(1001).energy).toBe(1)
    expect(st.snapshot(1001).right.seen).toBe(false)
  })

  it('pulses on every beat and harder when a new bar starts', () => {
    const st = new SenseState()
    // 4 beats per bar: beats 3 → 4 cross into bar 1.
    st.noteEvent(ev('/clock/beat', [3, 0, 120], 1000))
    let s = st.snapshot(1000)
    expect(s.beatPulse).toBeCloseTo(1)
    expect(s.barPulse).toBe(0) // the first beat we hear can't tell us a bar started
    expect(st.snapshot(1500).beatPulse).toBeLessThan(0.05)

    st.noteEvent(ev('/clock/beat', [4, 1, 120], 1500))
    s = st.snapshot(1500)
    expect(s.beatPulse).toBeCloseTo(1)
    expect(s.barPulse).toBeCloseTo(1)
    expect(s.engineAlive).toBe(true)

    st.noteEvent(ev('/clock/beat', [5, 1, 120], 2000))
    expect(st.snapshot(2000).barPulse).toBeLessThan(0.3)
    expect(st.snapshot(2000 + ENGINE_STALE_MS + 1).engineAlive).toBe(false)
  })

  it('tracks root cues', () => {
    const st = new SenseState()
    st.noteEvent(ev('/visual/cue', ['root', 5], 1000))
    expect(st.snapshot(1000).root).toBe(5)
    st.noteEvent(ev('/visual/cue', ['root', -2], 2000))
    expect(st.snapshot(2000).root).toBe(-2)
  })

  it('follows the canopy cue while the engine runs, presence otherwise', () => {
    const st = new SenseState()
    st.noteEvent(sense('/sense/presence', [1], 1000))
    // No engine yet: canopy follows presence.
    expect(st.snapshot(1000).canopy).toBe(true)

    // Engine running and the canopy layer hasn't come in yet.
    st.noteEvent(ev('/clock/beat', [1, 0, 120], 1100))
    st.noteEvent(ev('/visual/cue', ['layer', 1, 0], 1100))
    expect(st.snapshot(1200).canopy).toBe(false)
    // The cue lands on the bar: now it's on. Other layers don't count.
    st.noteEvent(ev('/visual/cue', ['layer', 1, 1], 1300))
    st.noteEvent(ev('/visual/cue', ['layer', 0, 0], 1300))
    expect(st.snapshot(1300).canopy).toBe(true)
  })

  it('passes the engine storm through while it keeps arriving', () => {
    const st = new SenseState()
    expect(st.snapshot(1000).engineStorm).toBeNull()
    st.noteEvent(ev('/engine/storm', [0.4], 1000))
    expect(st.snapshot(1100).engineStorm).toBeCloseTo(0.4)
    st.noteEvent(ev('/engine/storm', [7], 1200))
    expect(st.snapshot(1200).engineStorm).toBe(1)
    expect(st.snapshot(1200 + STORM_STALE_MS + 1).engineStorm).toBeNull()
  })

  it('flashes briefly on slate', () => {
    const st = new SenseState()
    st.noteEvent(ev('/visual/slate', [], 1000))
    expect(st.snapshot(1000).slate).toBe(true)
    expect(st.snapshot(1000 + SLATE_FLASH_MS - 1).slate).toBe(true)
    expect(st.snapshot(1000 + SLATE_FLASH_MS).slate).toBe(false)
  })
})
