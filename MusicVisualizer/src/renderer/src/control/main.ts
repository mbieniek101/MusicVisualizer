/**
 * Control window: the settings panel.
 *
 * It's built from independent panels, top to bottom. Each one sends its
 * changes through window.api to main, which saves them and forwards them to
 * the output window. This window never draws visuals or touches audio, so it
 * stays responsive while the output is busy.
 */
import './control.css'
import { Pane } from 'tweakpane'
import { MODES, lookParam, modeFor } from '../modes'
import { outputParams } from '../params/outputParams'
import { createOutputPanel } from './outputPanel'
import { createAudioPanel } from './audioPanel'
import { createParamsPanel } from './paramsPanel'
import { createStatsPanel } from './statsPanel'

const pane = new Pane({ container: document.getElementById('pane') as HTMLElement })

const outputPanel = createOutputPanel(pane)
const audioPanel = createAudioPanel(pane)

// The Look dropdown, then one folder of sliders per look. Only the chosen
// look's folder is shown; the others keep their values for when you switch back.
const lookPanel = createParamsPanel(pane, [lookParam], {
  resetButton: false,
  onChange: (values) => showLook(values.look)
})
const modeFolders = MODES.map((mode) => ({ mode, folder: pane.addFolder({ title: mode.name }) }))
function showLook(look: number): void {
  const active = modeFor(look)
  for (const { mode, folder } of modeFolders) folder.hidden = mode !== active
}
showLook(lookParam.default) // until the saved choice arrives
const modePanels = modeFolders.map(({ mode, folder }) => createParamsPanel(folder, mode.params))
const outputParamsPanel = createParamsPanel(pane, outputParams, { resetButton: false })
createStatsPanel(pane)

// Fill each panel with the current state from main.
void outputPanel.init()
void audioPanel.init()
void lookPanel.init()
modePanels.forEach((p) => void p.init())
void outputParamsPanel.init()
