/**
 * Every look the visualizer has, and the "Look" dropdown that picks one.
 *
 * The choice is stored as an ordinary parameter (`look` = index into MODES),
 * so it's saved with the sliders and reaches the output window the same way.
 */
import type { ParamSpec } from '../params/types'
import { forestMode } from './forest'
import { vhsLakeMode } from './vhsLake'
import type { Mode } from './types'

/** Order matters: `look` stores the index. Add new modes at the END so saved choices still match. */
export const MODES: Mode[] = [forestMode, vhsLakeMode]

export const lookParam: ParamSpec = {
  key: 'look',
  label: 'Look',
  group: 'Look',
  min: 0,
  max: MODES.length - 1,
  step: 1,
  // Forest by default: it's the look that answers MusicSuite's body tracking.
  default: 0,
  options: Object.fromEntries(MODES.map((m, i) => [m.name, i]))
}

/** The mode for a `look` value, falling back to the first for anything out of range. */
export function modeFor(look: number | undefined): Mode {
  const i = Math.round(look ?? 0)
  return MODES[i] ?? MODES[0]
}

/** Every mode's sliders, for building default values. */
export const allModeParams: ParamSpec[] = MODES.flatMap((m) => m.params)
