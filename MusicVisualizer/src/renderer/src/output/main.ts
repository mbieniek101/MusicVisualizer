/**
 * Output window: owns the WebGL canvas, the audio input and the render loop.
 *
 * Each frame:
 *   audio features ──┐
 *   MusicSuite state ┼─▶ mode.map() ──▶ glide ──▶ scene.render()
 *   slider values ───┘
 *
 * Per-frame work never crosses IPC. Slider changes arrive occasionally and are
 * copied into a local object; audio is analyzed right here, next to the loop.
 * MusicSuite messages (body tracking, beat clock, cues) are pushed in by main
 * as they arrive; SenseState keeps only the newest of each, and the loop reads
 * a snapshot once per frame. We also time how old the sense data is when it
 * reaches the screen.
 */
import './output.css'
import type { Scene } from '../render/types'
import { allModeParams, lookParam, modeFor } from '../modes'
import type { Mode } from '../modes/types'
import { outputParams } from '../params/outputParams'
import { defaultValues } from '../params/types'
import { SILENT_FEATURES } from '../audio/types'
import { ParamGlide } from '../mapping/glide'
import { startAudioInput, type AudioInput } from './audioInput'
import { SenseLatencyMeter } from '../musicsuite/senseLatency'
import { SenseState } from '../musicsuite/senseState'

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
    ...defaultValues([lookParam, ...allModeParams, ...outputParams]),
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

  // The look (mode) can change from the control window at any time; the scene,
  // mapper and glide belong to it, so all three are rebuilt when it does.
  let mode: Mode = modeFor(params.look)
  let mapper = mode.createMapper()
  let glide = new ParamGlide(mode.glide)
  let scene: Scene | null = null
  const buildScene = (): void => {
    scene?.dispose()
    try {
      scene = mode.createScene(gl)
      errorBox.hidden = true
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
  canvas.addEventListener('webglcontextrestored', () => {
    scene = null // the old GL objects died with the context; nothing to dispose
    buildScene()
  })

  // MusicSuite: each message only updates SenseState (a few assignments); the
  // loop reads a snapshot per frame. Never redraw per message.
  const sense = new SenseState()
  const senseLatency = new SenseLatencyMeter()
  window.api.onMusicSuiteEvent((e) => {
    sense.noteEvent(e)
    senseLatency.noteEvent(e)
  })

  let time = 0
  let last = performance.now()
  let frames = 0
  let statsWindowStart = last

  const frame = (now: number): void => {
    // Clamp dt so a stall (window dragged, laptop asleep) doesn't jump the animation.
    const dt = Math.min((now - last) / 1000, 0.1)
    last = now

    // Switched looks in the control window? Swap scene and glide before drawing.
    const wanted = modeFor(params.look)
    if (wanted !== mode) {
      mode = wanted
      mapper = mode.createMapper()
      glide = new ParamGlide(mode.glide)
      buildScene()
    }

    // Listen and look, then decide what to draw: slider values adjusted by the
    // audio and the room, eased toward those targets so changes flow in.
    const features = audio ? audio.update(dt) : SILENT_FEATURES
    const room = sense.snapshot(Date.now())
    const targets = mapper(params, features, room, dt)
    // The mode can adjust smoothness itself (the lake makes hard playing snappier).
    const live = glide.update(targets, dt, targets.smoothness ?? params.smoothness)

    time += dt * live.speed

    resizeCanvas(params.renderScale)
    gl.viewport(0, 0, canvas.width, canvas.height)
    if (room.slate) {
      // Slate: a plain white frame, whatever the look, so a video camera filming
      // the wall can line its picture up with the engine's click. Skips the
      // scene entirely, so it lands on the very next frame.
      gl.clearColor(1, 1, 1, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
    } else if (scene) {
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
