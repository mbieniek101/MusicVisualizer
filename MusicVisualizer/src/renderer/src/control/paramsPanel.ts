/**
 * One slider (or dropdown, for specs with `options`) per parameter, grouped
 * into folders by `group`, plus a reset button. Built entirely from ParamSpec
 * lists, so new parameters show up without touching this file.
 *
 * `parent` is the pane itself or a folder in it (each look gets its own folder).
 */
import type { FolderApi } from 'tweakpane'
import type { ParamValues } from '../../../shared/ipc'
import { defaultValues, type ParamSpec } from '../params/types'

export interface ParamsPanelOptions {
  /** Show a "Reset sliders to defaults" button (default true). */
  resetButton?: boolean
  /** Called after any value changes, from the user or from a reset/init. */
  onChange?: (values: ParamValues) => void
}

export function createParamsPanel(
  pane: FolderApi,
  specs: ParamSpec[],
  options: ParamsPanelOptions = {}
): { init(): Promise<void> } {
  const values = defaultValues(specs)
  const folders = new Map<string, FolderApi>()

  for (const spec of specs) {
    let folder = folders.get(spec.group)
    if (!folder) {
      folder = pane.addFolder({ title: spec.group })
      folders.set(spec.group, folder)
    }
    folder
      .addBinding(values, spec.key, {
        label: spec.label,
        min: spec.min,
        max: spec.max,
        step: spec.step,
        // With `options` Tweakpane shows a dropdown and ignores min/max/step.
        ...(spec.options ? { options: spec.options } : {})
      })
      .on('change', (ev) => {
        window.api.sendParams({ [spec.key]: ev.value })
        options.onChange?.(values)
      })
  }

  const refreshAll = (): void => folders.forEach((f) => f.refresh())

  if (options.resetButton ?? true) {
    pane.addButton({ title: 'Reset sliders to defaults' }).on('click', () => {
      Object.assign(values, defaultValues(specs))
      refreshAll()
      window.api.sendParams(values)
      options.onChange?.(values)
    })
  }

  return {
    async init() {
      // Show the saved values (or the current ones, if this window was reloaded).
      const saved = await window.api.getParams()
      for (const spec of specs) {
        if (spec.key in saved) values[spec.key] = saved[spec.key]
      }
      refreshAll()
      // Push the full set so main and the output window match what the sliders show.
      window.api.sendParams(values)
      options.onChange?.(values)
    }
  }
}
