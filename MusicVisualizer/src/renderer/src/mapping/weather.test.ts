import { describe, expect, it } from 'vitest'
import type { ParamValues } from '../../../shared/ipc'
import { PondWeather } from './weather'
import { lakeReactivityParams, lakeWeatherParams } from './lakeMapping'
import { defaultValues } from '../params/types'
import { SILENT_FEATURES } from '../audio/types'
import { IDLE_SENSE, type SenseFeatures } from '../musicsuite/senseState'

const base: ParamValues = {
  ...defaultValues([...lakeWeatherParams, ...lakeReactivityParams]),
  mirrorCamera: 1
}
const DT = 1 / 60

/** Run `seconds` of frames with the same inputs; returns the last Weather. */
function run(
  w: PondWeather,
  seconds: number,
  sense: SenseFeatures = IDLE_SENSE,
  momentum = 0,
  b = base
): ReturnType<PondWeather['update']> {
  let out = w.update(b, { ...SILENT_FEATURES, momentum }, sense, DT)
  for (let t = DT; t < seconds; t += DT)
    out = w.update(b, { ...SILENT_FEATURES, momentum }, sense, DT)
  return out
}

const moving: SenseFeatures = { ...IDLE_SENSE, energy: 1, senseAlive: true, present: true }

describe('PondWeather', () => {
  it('stays perfectly calm with nothing going on', () => {
    const out = run(new PondWeather(), 10)
    expect(out.storm).toBe(0)
    expect(out.gust).toBe(0)
  })

  it('builds to ~90% over "Builds over" seconds of hard movement', () => {
    const w = new PondWeather()
    const early = run(w, 0.5, moving)
    expect(early.storm).toBeLessThan(0.5) // not instant: a gale gathers
    const built = run(w, base.stormBuild - 0.5, moving)
    expect(built.storm).toBeGreaterThan(0.85)
    expect(built.storm).toBeLessThan(0.95)
  })

  it('returns to stillness over "Calms over" seconds once you stop', () => {
    const w = new PondWeather()
    run(w, 10, moving)
    const calming = run(w, base.stormCalm)
    expect(calming.storm).toBeLessThan(0.12)
    const still = run(w, base.stormCalm * 2)
    expect(still.storm).toBeLessThan(0.01)
  })

  it('builds from playing momentum too, and from the manual Storm slider', () => {
    expect(run(new PondWeather(), 8, IDLE_SENSE, 1).storm).toBeGreaterThan(0.95)
    expect(
      run(new PondWeather(), 8, IDLE_SENSE, 0, { ...base, stormManual: 0.5 }).storm
    ).toBeCloseTo(0.5, 2)
  })

  it('uses the engine storm in place of its own body estimate when it arrives', () => {
    const engine = { ...moving, engineStorm: 0.3 }
    // Energy is 1, but the engine says 0.3: the engine wins for body movement.
    expect(run(new PondWeather(), 10, engine).storm).toBeCloseTo(0.3, 2)
    // And it shows right away: the engine has already eased it.
    expect(new PondWeather().update(base, SILENT_FEATURES, engine, DT).storm).toBeCloseTo(0.3, 5)
    // Body motion → storm at 0 turns the engine storm off too.
    expect(run(new PondWeather(), 2, engine, 0, { ...base, reactBodyStorm: 0 }).storm).toBe(0)
  })

  it('accumulates drift, faster in a gale, so it never jumps', () => {
    const w = new PondWeather()
    const a = run(w, 1).drift
    const b = run(w, 1).drift
    run(w, 10, moving)
    const c = run(w, 1, moving).drift
    const d = run(w, 1, moving).drift
    expect(b - a).toBeLessThan(0.05)
    expect(d - c).toBeGreaterThan(0.5)
  })

  it('measures hand speed (mirrored, y up) and turns a sweep into storm and a flick into a gust', () => {
    const w = new PondWeather()
    // A right hand sweeping across the camera image at 2 image-widths per second.
    let out = w.update(base, SILENT_FEATURES, IDLE_SENSE, DT)
    let x = 0.1
    for (let i = 0; i < 20; i++) {
      x += 2 * DT
      const sense = { ...IDLE_SENSE, senseAlive: true, right: { x, y: 0.5, seen: true } }
      out = w.update(base, SILENT_FEATURES, sense, DT)
    }
    expect(out.right.on).toBe(1)
    expect(out.right.vx).toBeLessThan(-1.5) // mirrored: moving right in the image = left on screen
    expect(out.right.x).toBeCloseTo(1 - x, 5)
    expect(out.storm).toBeGreaterThan(0)
    // Hand lost: drag settles and the hand turns off.
    out = run(w, 2)
    expect(out.right.on).toBe(0)
    expect(Math.abs(out.right.vx)).toBeLessThan(0.01)
  })

  it('does not count a hand reappearing somewhere else as a fast move', () => {
    const w = new PondWeather()
    w.update(base, SILENT_FEATURES, { ...IDLE_SENSE, right: { x: 0.1, y: 0.5, seen: true } }, DT)
    w.update(base, SILENT_FEATURES, IDLE_SENSE, DT)
    const out = w.update(
      base,
      SILENT_FEATURES,
      { ...IDLE_SENSE, right: { x: 0.9, y: 0.5, seen: true } },
      DT
    )
    expect(out.right.vx).toBe(0)
    expect(out.gust).toBe(0)
  })
})
