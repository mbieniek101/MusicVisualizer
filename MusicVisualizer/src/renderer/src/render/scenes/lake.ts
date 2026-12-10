/**
 * The ink pond scene (file still named lake): compiles lake.frag.glsl and feeds it parameters each frame.
 * All the visual logic is in the shader; this file only moves numbers across.
 */
import vertexSource from '../fullscreen.vert.glsl?raw'
import fragmentSource from './lake.frag.glsl?raw'
import { createFullscreenTriangle, createProgram, getUniforms } from '../gl'
import type { FrameState, Scene } from '../types'

const UNIFORMS = [
  'uResolution',
  'uTime',
  'uZoom',
  'uWarp',
  'uDetail',
  'uHue',
  'uColorSpread',
  'uSaturation',
  'uBrightness',
  'uBlackLevel',
  'uSoftness',
  'uTwist',
  'uTwistDeep',
  'uSwell',
  'uStretch',
  'uChop',
  'uDrift',
  'uHandR',
  'uHandRVel',
  'uHandL',
  'uHandLVel'
] as const

export function createLakeScene(gl: WebGL2RenderingContext): Scene {
  const program = createProgram(gl, vertexSource, fragmentSource)
  const u = getUniforms(gl, program, UNIFORMS)
  const triangle = createFullscreenTriangle(gl)

  return {
    render({ time, width, height, params }: FrameState) {
      gl.useProgram(program)
      gl.uniform2f(u.uResolution, width, height)
      gl.uniform1f(u.uTime, time)
      gl.uniform1f(u.uZoom, params.zoom)
      gl.uniform1f(u.uWarp, params.warp)
      // `detail` is the storm-raised, fractional version of the Detail slider.
      gl.uniform1f(u.uDetail, params.detail ?? params.octaves)
      gl.uniform1f(u.uHue, params.hue)
      gl.uniform1f(u.uColorSpread, params.colorSpread)
      gl.uniform1f(u.uSaturation, params.saturation)
      gl.uniform1f(u.uBrightness, params.brightness)
      gl.uniform1f(u.uBlackLevel, params.blackLevel)
      gl.uniform1f(u.uSoftness, params.softness)
      gl.uniform1f(u.uTwist, params.twist)
      gl.uniform1f(u.uTwistDeep, params.twistDeep)
      gl.uniform1f(u.uSwell, params.swell)
      gl.uniform1f(u.uStretch, params.stretch ?? 0)
      gl.uniform1f(u.uChop, params.chop ?? 0)
      gl.uniform1f(u.uDrift, params.drift ?? 0)
      gl.uniform3f(u.uHandR, params.handRX ?? 0.5, params.handRY ?? 0.5, params.handROn ?? 0)
      gl.uniform2f(u.uHandRVel, params.handRVX ?? 0, params.handRVY ?? 0)
      gl.uniform3f(u.uHandL, params.handLX ?? 0.5, params.handLY ?? 0.5, params.handLOn ?? 0)
      gl.uniform2f(u.uHandLVel, params.handLVX ?? 0, params.handLVY ?? 0)
      triangle.draw()
    },
    dispose() {
      triangle.dispose()
      gl.deleteProgram(program)
    }
  }
}
