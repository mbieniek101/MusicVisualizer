/**
 * The forest scene: compiles forest.frag.glsl and feeds it values each frame.
 * All the drawing is in the shader; this file only moves numbers across.
 * The values come from mapping/forestMapping.ts (sliders + your body, glided).
 */
import vertexSource from '../fullscreen.vert.glsl?raw'
import fragmentSource from './forest.frag.glsl?raw'
import { createFullscreenTriangle, createProgram, getUniforms } from '../gl'
import type { FrameState, Scene } from '../types'

const UNIFORMS = [
  'uResolution',
  'uTime',
  'uTrees',
  'uMoon',
  'uMist',
  'uWind',
  'uFireflies',
  'uFireflyY',
  'uWake',
  'uCanopy',
  'uPulse',
  'uPan',
  'uHue',
  'uBrightness',
  'uWispSize',
  'uRight',
  'uLeft'
] as const

export function createForestScene(gl: WebGL2RenderingContext): Scene {
  const program = createProgram(gl, vertexSource, fragmentSource)
  const u = getUniforms(gl, program, UNIFORMS)
  const triangle = createFullscreenTriangle(gl)

  return {
    render({ time, width, height, params: v }: FrameState) {
      gl.useProgram(program)
      gl.uniform2f(u.uResolution, width, height)
      gl.uniform1f(u.uTime, time)
      gl.uniform1f(u.uTrees, v.trees)
      gl.uniform1f(u.uMoon, v.moon)
      gl.uniform1f(u.uMist, v.mist)
      gl.uniform1f(u.uWind, v.wind)
      gl.uniform1f(u.uFireflies, v.fireflies)
      gl.uniform1f(u.uFireflyY, v.fireflyY)
      gl.uniform1f(u.uWake, v.wake)
      gl.uniform1f(u.uCanopy, v.canopy)
      gl.uniform1f(u.uPulse, v.pulse)
      gl.uniform1f(u.uPan, v.pan)
      gl.uniform1f(u.uHue, v.hue)
      gl.uniform1f(u.uBrightness, v.brightness)
      gl.uniform1f(u.uWispSize, v.wispSize)
      gl.uniform3f(u.uRight, v.rightX, v.rightY, v.rightOn)
      gl.uniform3f(u.uLeft, v.leftX, v.leftY, v.leftOn)
      triangle.draw()
    },
    dispose() {
      triangle.dispose()
      gl.deleteProgram(program)
    }
  }
}
