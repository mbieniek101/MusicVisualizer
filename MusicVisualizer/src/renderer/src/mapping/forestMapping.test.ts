import { describe, expect, it } from 'vitest'
import { forestGlide, forestReactivityParams, mapForest } from './forestMapping'
import { forestParams } from '../params/forestParams'
import { defaultValues } from '../params/types'
import { SILENT_FEATURES } from '../audio/types'
import { IDLE_SENSE, type SenseFeatures } from '../musicsuite/senseState'

const base = defaultValues([...forestParams, ...forestReactivityParams])
const here: SenseFeatures = { ...IDLE_SENSE, present: true, senseAlive: true }
const map = (sense: SenseFeatures, b = base): Record<string, number> =>
  mapForest(b, SILENT_FEATURES, sense)

describe('mapForest', () => {
  it('rests at the slider values in an empty room', () => {
    const p = map(IDLE_SENSE)
    expect(p.moon).toBe(base.forestMoon)
    expect(p.mist).toBe(base.forestMist)
    expect(p.speed).toBe(base.forestSpeed)
    expect(p.rightOn).toBe(0)
    expect(p.leftOn).toBe(0)
    expect(p.pan).toBe(0)
    expect(p.pulse).toBe(0)
    expect(p.canopy).toBe(0)
    expect(p.wake).toBe(0)
  })

  it('outputs everything the forest scene and output loop read', () => {
    const p = map(here)
    for (const key of [
      'speed',
      'smoothness',
      'trees',
      'moon',
      'mist',
      'wind',
      'fireflies',
      'fireflyY',
      'wake',
      'canopy',
      'pulse',
      'pan',
      'hue',
      'brightness',
      'wispSize',
      'rightX',
      'rightY',
      'rightOn',
      'leftX',
      'leftY',
      'leftOn'
    ]) {
      expect(Number.isFinite(p[key]), key).toBe(true)
    }
    // Every glided key is one the mapping produces.
    for (const key of Object.keys(forestGlide)) expect(key in p, key).toBe(true)
  })

  it('puts a light at each seen hand, mirrored, with y flipped to point up', () => {
    const p = map({ ...here, right: { x: 0.2, y: 0.1, seen: true } })
    expect(p.rightX).toBeCloseTo(0.8) // mirror on by default
    expect(p.rightY).toBeCloseTo(0.9) // camera y 0.1 (near the top) → high on screen
    expect(p.rightOn).toBeGreaterThan(0)
    expect(p.leftOn).toBe(0)

    const unmirrored = map(
      { ...here, right: { x: 0.2, y: 0.1, seen: true } },
      {
        ...base,
        mirrorCamera: 0
      }
    )
    expect(unmirrored.rightX).toBeCloseTo(0.2)
  })

  it('opens the moonlight and thins the mist as the right hand rises', () => {
    const low = map({ ...here, right: { x: 0.5, y: 0.9, seen: true } })
    const high = map({ ...here, right: { x: 0.5, y: 0.1, seen: true } })
    expect(high.moon).toBeGreaterThan(low.moon)
    expect(high.mist).toBeLessThan(low.mist)
  })

  it('lifts the fireflies with the left hand', () => {
    const low = map({ ...here, left: { x: 0.5, y: 0.9, seen: true } })
    const high = map({ ...here, left: { x: 0.5, y: 0.1, seen: true } })
    expect(high.fireflyY).toBeGreaterThan(low.fireflyY)
  })

  it('turns movement into wind, fireflies and speed', () => {
    const still = map(here)
    const moving = map({ ...here, energy: 1 })
    expect(moving.wind).toBeGreaterThan(still.wind)
    expect(moving.fireflies).toBeGreaterThan(still.fireflies)
    expect(moving.speed).toBeGreaterThan(still.speed)
  })

  it('wakes with presence, and an amount of 0 keeps it always awake', () => {
    expect(map(here).wake).toBe(1)
    expect(map(IDLE_SENSE).wake).toBe(0)
    expect(map(IDLE_SENSE, { ...base, reactPresenceWake: 0 }).wake).toBe(1)
  })

  it('follows the engine: beat pulse, canopy cue, key changes', () => {
    const p = map({ ...here, beatPulse: 1, barPulse: 1, canopy: true, root: 5 })
    expect(p.pulse).toBeGreaterThan(0)
    expect(p.canopy).toBe(1)
    expect(p.hue).toBeGreaterThan(base.forestHue)
  })

  it('slides the trees when you walk', () => {
    const left = map({ ...here, body: { x: 0.9, y: 0.5, seen: true } })
    const right = map({ ...here, body: { x: 0.1, y: 0.5, seen: true } })
    expect(left.pan).toBeLessThan(0)
    expect(right.pan).toBeGreaterThan(0)
  })

  it('turns each connection off at amount 0', () => {
    const off = {
      ...base,
      reactHandLight: 0,
      reactRightMoon: 0,
      reactEnergyWind: 0,
      reactWalkParallax: 0,
      reactBeatPulse: 0,
      reactRootColor: 0
    }
    const p = map(
      {
        ...here,
        right: { x: 0.2, y: 0.1, seen: true },
        body: { x: 0.9, y: 0.5, seen: true },
        energy: 1,
        beatPulse: 1,
        root: 5
      },
      off
    )
    const rest = map(here, off)
    expect(p.rightOn).toBe(0)
    expect(p.moon).toBe(base.forestMoon)
    expect(p.wind).toBe(rest.wind)
    expect(p.pan).toBeCloseTo(0)
    expect(p.pulse).toBe(0)
    expect(p.hue).toBe(base.forestHue)
  })
})
