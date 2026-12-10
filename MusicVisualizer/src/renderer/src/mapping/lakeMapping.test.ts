import { describe, expect, it } from 'vitest'
import {
  CALM_WEATHER,
  lakeGlide,
  lakeReactivityParams,
  lakeWeatherParams,
  mapLake
} from './lakeMapping'
import { lakeParams } from '../params/lakeParams'
import { defaultValues } from '../params/types'
import { SILENT_FEATURES, type AudioFeatures } from '../audio/types'

const base = defaultValues([...lakeParams, ...lakeWeatherParams, ...lakeReactivityParams])
const gale = { ...CALM_WEATHER, storm: 1 }
const loud: AudioFeatures = {
  ...SILENT_FEATURES,
  level: 1,
  low: 1,
  mid: 1,
  high: 1,
  onset: 1,
  brightness: 0.5,
  momentum: 1,
  surge: 1
}

describe('mapLake', () => {
  it('leaves everything at the slider values when there is no audio', () => {
    const quiet = mapLake(base, SILENT_FEATURES)
    for (const key of ['speed', 'blackLevel', 'warp', 'hue', 'brightness', 'zoom']) {
      expect(quiet[key]).toBeCloseTo(base[key], 10)
    }
    expect(quiet.swell).toBe(0)
    expect(quiet.twistDeep).toBeCloseTo(base.twist, 10)
  })

  it('makes loud playing faster, more covered, more warped, brighter and swelling', () => {
    const out = mapLake(base, loud)
    expect(out.speed).toBeGreaterThan(base.speed)
    expect(out.blackLevel).toBeLessThan(base.blackLevel)
    expect(out.warp).toBeGreaterThan(base.warp)
    expect(out.brightness).toBeGreaterThan(base.brightness)
    expect(out.swell).toBeGreaterThan(0)
  })

  it('does nothing when every reactivity amount is 0', () => {
    const off = { ...base }
    for (const spec of lakeReactivityParams) off[spec.key] = 0
    const out = mapLake(off, loud)
    for (const key of ['speed', 'blackLevel', 'warp', 'brightness', 'zoom', 'colorSpread']) {
      expect(out[key]).toBeCloseTo(off[key], 10)
    }
    expect(out.swell).toBe(0)
  })

  it('shoves the flow forward on a surge, more than loudness alone does', () => {
    const steady = mapLake(base, { ...loud, surge: 0, momentum: 0 })
    const shoved = mapLake(base, { ...loud, surge: 1, momentum: 0 })
    expect(shoved.speed).toBeGreaterThan(steady.speed + 1)
    expect(shoved.swell).toBeGreaterThan(steady.swell)
  })

  it('turns a storm into a gale: faster, wilder, finer, streaked, choppy, more responsive', () => {
    const calm = mapLake(base, SILENT_FEATURES, CALM_WEATHER)
    const storm = mapLake(base, SILENT_FEATURES, gale)
    expect(storm.speed).toBeGreaterThan(calm.speed + 1)
    expect(storm.warp).toBeGreaterThan(calm.warp + 2)
    expect(storm.detail).toBeGreaterThan(calm.detail)
    expect(storm.stretch).toBeGreaterThan(0.5)
    expect(storm.chop).toBeGreaterThan(0.5)
    expect(storm.colorSpread).toBeGreaterThan(calm.colorSpread)
    expect(storm.smoothness).toBeLessThan(calm.smoothness)
    expect(storm.smoothness).toBeGreaterThan(0) // never drops to no smoothing at all
  })

  it('is a still pond with no storm: no streaks, no chop, slider detail', () => {
    const calm = mapLake(base, SILENT_FEATURES, CALM_WEATHER)
    expect(calm.stretch).toBe(0)
    expect(calm.chop).toBe(0)
    expect(calm.detail).toBe(base.octaves)
    expect(calm.speed).toBe(base.speed)
  })

  it('keeps a light storm gentle (the gale looks ramp in as storm²)', () => {
    const light = mapLake(base, SILENT_FEATURES, { ...CALM_WEATHER, storm: 0.3 })
    const full = mapLake(base, SILENT_FEATURES, gale)
    expect(light.chop).toBeLessThan(full.chop * 0.15)
    expect(light.stretch).toBeLessThan(full.stretch * 0.15)
  })

  it('Gale strength 0 keeps the pond calm whatever the storm', () => {
    const tame = mapLake({ ...base, galeStrength: 0 }, SILENT_FEATURES, gale)
    expect(tame.chop).toBe(0)
    expect(tame.speed).toBe(base.speed)
  })

  it('passes the hands through for stirring, scaled by the amount', () => {
    const w = { ...CALM_WEATHER, right: { x: 0.3, y: 0.7, vx: 1, vy: -0.5, on: 1 } }
    const out = mapLake(base, SILENT_FEATURES, w)
    expect(out.handRX).toBe(0.3)
    expect(out.handRVX).toBe(1)
    expect(out.handROn).toBe(1)
    const off = mapLake({ ...base, reactHandStir: 0 }, SILENT_FEATURES, w)
    expect(off.handRVX).toBe(0)
    expect(off.handROn).toBe(0)
  })

  it('only glides keys it produces', () => {
    const out = mapLake(base, loud, gale)
    for (const key of Object.keys(lakeGlide)) expect(key in out, key).toBe(true)
  })

  it('winds the whirlpool with bends, in the direction of the bend', () => {
    const unbent = mapLake(base, { ...loud, bend: 0 })
    const up = mapLake(base, { ...loud, bend: 1 })
    const down = mapLake(base, { ...loud, bend: -1 })
    expect(unbent.twist).toBeCloseTo(base.twist, 10)
    expect(up.twist).toBeGreaterThan(base.twist + 1)
    expect(down.twist).toBeLessThan(base.twist - 1)
    expect(up.hue).toBeGreaterThan(unbent.hue)
    // The deep currents head for the same whirlpool (they just get there later).
    expect(up.twistDeep).toBeCloseTo(up.twist, 10)
  })

  it('moves the liquid, not the view: surges never zoom the frame', () => {
    expect(mapLake(base, loud).zoom).toBe(base.zoom)
  })

  it('never pushes the black level below 0', () => {
    const out = mapLake({ ...base, blackLevel: 0.05, reactLevelCoverage: 2 }, loud)
    expect(out.blackLevel).toBe(0)
  })

  it('does not modify the slider values it was given', () => {
    const copy = { ...base }
    mapLake(base, loud)
    expect(base).toEqual(copy)
  })
})
