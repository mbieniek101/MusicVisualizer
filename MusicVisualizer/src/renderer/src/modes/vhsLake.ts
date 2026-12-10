import { lakeParams } from '../params/lakeParams'
import { createLakeScene } from '../render/scenes/lake'
import { lakeGlide, lakeReactivityParams, lakeWeatherParams, mapLake } from '../mapping/lakeMapping'
import { PondWeather } from '../mapping/weather'
import type { Mode } from './types'

/**
 * The ink pond: colored ink drifting on still water, whipped into a gale by
 * playing momentum and body movement, settling back to calm when you stop.
 * (The VHS-failure FX arrive in milestone 2; the file keeps its old name.)
 */
export const vhsLakeMode: Mode = {
  name: 'Ink pond',
  params: [...lakeParams, ...lakeWeatherParams, ...lakeReactivityParams],
  createScene: createLakeScene,
  createMapper: () => {
    // The storm builds and calms over seconds, so it lives here between frames.
    const weather = new PondWeather()
    return (base, audio, sense, dt) => mapLake(base, audio, weather.update(base, audio, sense, dt))
  },
  glide: lakeGlide
}
