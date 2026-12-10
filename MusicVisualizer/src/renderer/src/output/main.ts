/**
 * Output window: owns the WebGL canvas, the audio input and the render loop.
 *
 * Each frame:
 *   audio features ─┐
 *   slider values ──┴─▶ mode.map() ──▶ glide ──▶ scene.render()
 *
 * Per-frame work never crosses IPC. Slider changes arrive occasionally and are
 * copied into a local object; audio is analyzed right here, next to the loop.
 * MusicSuite messages (body tracking, beat clock) are pushed in by main as they
 * arrive; we keep the latest per address and time how old the sense data is
 * when it reaches the screen.
 */
import './output.css'
import type { Scene } from '../render/types'
import { activeMode } from '../modes/vhsLake'
import { outputParams } from '../params/outputParams'
import { defaultValues } from '../params/types'
import { SILENT_FEATURES } from '../audio/types'
import { ParamGlide } from '../mapping/glide'
import { startAudioInput, type AudioInput } from './audioInput'
import { SenseLatencyMeter } from '../musicsuite/senseLatency'
import type { OscArg } from '../../../shared/musicSuite'

const canvas = document.getElementById('stage') as HTMLCanvasElement
const errorBox = document.getElementById('error') as HTMLPreElement

function showError(message: string): void {
  console.error(message)
  errorBox.textContent = message
  errorBox.hidden = false
}

/** Match the canvas's pixel buffer to its on-screen size × render scale. */
function resizeCanvas(renderScale: number): void {
  const scale = window.devicePixelRatio * renderScale
  const width = Math.max(1, Math.floor(canvas.clientWidth * scale))
  const height = Math.max(1, Math.floor(canvas.clientHeight * scale))
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
}

function setupFullscreenControls(): void {
  let fullscreen = false
  const apply = (on: boolean): void => {
    fullscreen = on
    document.body.classList.toggle('fullscreen', on) // hides the cursor
  }
  window.api.getOutputState().then((s) => apply(s.fullscreen))
  window.api.onOutputState((s) => apply(s.fullscreen))

  window.addEventListener('keydown', (e) => {
    if (e.key === 'f' || e.key === 'F' || e.key === 'F11') {
      e.preventDefault()
      window.api.toggleOutputFullscreen()
    } else if (e.key === 'Escape' && fullscreen) {
      window.api.toggleOutputFullscreen()
    }
  })
  canvas.addEventListener('dblclick', () => window.api.toggleOutputFullscreen())
}

async function start(): Promise<void> {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance'
  })
  if (!gl) {
    showError('WebGL2 is not available. Try updating your graphics drivers.')
    return
  }

  // Slider values: defaults, then whatever main remembers (saved settings, or
  // the current values after a reload).
  const params = {
    ...defaultValues([...activeMode.params, ...outputParams]),
    ...(await window.api.getParams())
  }
  window.api.onParams((patch) => Object.assign(params, patch))

  setupFullscreenControls()

  // Audio failing to start shouldn't stop the visuals, so it's started separately
  // and the loop runs on silence until (and unless) it's ready.
  let audio: AudioInput | null = null
  startAudioInput()
    .then((input) => (audio = input))
    .catch((err) => {
      console.error('Audio input failed to start', err)
      window.api.sendAudioStatus({ state: 'error', message: String(err) })
    })

  let scene: Scene | null = null
  const buildScene = (): void => {
    try {
      scene = activeMode.createScene(gl)
    } catch (err) {
      scene = null
      showError(err instanceof Error ? err.message : String(err))
    }
  }
  buildScene()

  // The GPU can drop our context (driver reset, sleep). Rebuild when it comes back.
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    scene = null
  })
  canvas.addEventListener('webglcontextrestored', buildScene)

  // MusicSuite: store the newest value of each address on arrival and read it
  // while drawing, never redraw per message. Nothing maps these onto the
  // visuals yet; `latestMusicSuite.get('/sense/hand/right')` → [t_us, x, y, conf].
  const latestMusicSuite = new Map<string, OscArg[]>()
  const senseLatency = new SenseLatencyMeter()
  window.api.onMusicSuiteEvent((e) => {
    latestMusicSuite.set(e.address, e.args)
    senseLatency.noteEvent(e)
  })

  const glide = new ParamGlide(activeMode.glide)

  let time = 0
  let last = performance.now()
  let frames = 0
  let statsWindowStart = last

  const frame = (now: number): void => {
    // Clamp dt so a stall (window dragged, laptop asleep) doesn't jump the animation.
    const dt = Math.min((now - last) / 1000, 0.1)
    last = now

    // Listen, then decide what to draw: slider values adjusted by the audio,
    // eased toward those targets so changes flow in rather than snap.
    const features = audio ? audio.update(dt) : SILENT_FEATURES
    const targets = activeMode.map(params, features)
    // The mode can adjust smoothness itself (the lake makes hard playing snappier).
    const live = glide.update(targets, dt, targets.smoothness ?? params.smoothness)

    time += dt * live.speed

    resizeCanvas(params.renderScale)
    if (scene) {
      gl.viewport(0, 0, canvas.width, canvas.height)
      scene.render({ time, width: canvas.width, height: canvas.height, params: live })
    }
    // The frame is submitted: any sense data that arrived before it is now on its way to the screen.
    senseLatency.frameDrawn(Date.now())

    frames++
    if (now - statsWindowStart >= 1000) {
      const fps = (frames * 1000) / (now - statsWindowStart)
      window.api.sendStats({
        fps,
        width: canvas.width,
        height: canvas.height,
        sense: senseLatency.takeStats()
      })
      frames = 0
      statsWindowStart = now
    }

    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

start()
