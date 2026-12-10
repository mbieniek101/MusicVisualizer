/**
 * Preload script: the only bridge between web pages and Electron.
 *
 * It runs before each window's page loads, with access to `ipcRenderer`. Pages
 * themselves have no Node or Electron access at all (sandbox + context
 * isolation), so anything they can ask main to do has to be listed here.
 * Treat this file as an allowlisted API surface: every function is one narrow,
 * typed capability, never a generic "send any message" passthrough.
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import {
  IPC,
  type AudioFilePayload,
  type AudioInputInfo,
  type AudioMeters,
  type AudioStatus,
  type DisplayInfo,
  type OutputState,
  type ParamValues,
  type RenderStats,
  type VisualizerApi
} from '../shared/ipc'
import type { AudioSettings } from '../shared/audioSettings'
import type { MsEvent } from '../shared/musicSuite'

/** Subscribe to a main → renderer channel; returns an unsubscribe function. */
function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T): void => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: VisualizerApi = {
  sendParams: (patch) => ipcRenderer.send(IPC.paramsUpdate, patch),
  getParams: () => ipcRenderer.invoke(IPC.paramsGet),
  onParams: (callback) => subscribe<ParamValues>(IPC.paramsUpdate, callback),

  listDisplays: () => ipcRenderer.invoke(IPC.displaysList),
  onDisplaysChanged: (callback) => subscribe<DisplayInfo[]>(IPC.displaysChanged, callback),
  setOutputDisplay: (displayId) => ipcRenderer.send(IPC.outputSetDisplay, displayId),
  setOutputFullscreen: (on) => ipcRenderer.send(IPC.outputSetFullscreen, on),
  toggleOutputFullscreen: () => ipcRenderer.send(IPC.outputToggleFullscreen),
  getOutputState: () => ipcRenderer.invoke(IPC.outputGetState),
  onOutputState: (callback) => subscribe<OutputState>(IPC.outputState, callback),

  sendAudioSettings: (patch) => ipcRenderer.send(IPC.audioSettingsUpdate, patch),
  getAudioSettings: () => ipcRenderer.invoke(IPC.audioSettingsGet),
  onAudioSettings: (callback) => subscribe<AudioSettings>(IPC.audioSettingsUpdate, callback),

  sendAudioDevices: (devices) => ipcRenderer.send(IPC.audioDevices, devices),
  getAudioDevices: () => ipcRenderer.invoke(IPC.audioDevicesGet),
  onAudioDevices: (callback) => subscribe<AudioInputInfo[]>(IPC.audioDevices, callback),
  sendAudioStatus: (status) => ipcRenderer.send(IPC.audioStatus, status),
  getAudioStatus: () => ipcRenderer.invoke(IPC.audioStatusGet),
  onAudioStatus: (callback) => subscribe<AudioStatus>(IPC.audioStatus, callback),
  sendAudioMeters: (meters) => ipcRenderer.send(IPC.audioMeters, meters),
  onAudioMeters: (callback) => subscribe<AudioMeters>(IPC.audioMeters, callback),

  reconnectAudio: () => ipcRenderer.send(IPC.audioReconnect),
  onAudioReconnect: (callback) => subscribe<void>(IPC.audioReconnect, () => callback()),

  openAudioFile: () => ipcRenderer.invoke(IPC.audioOpenFile),
  onAudioFile: (callback) => subscribe<AudioFilePayload>(IPC.audioFile, callback),

  onMusicSuiteEvent: (callback) => subscribe<MsEvent>(IPC.musicSuiteEvent, callback),

  sendStats: (stats) => ipcRenderer.send(IPC.stats, stats),
  onStats: (callback) => subscribe<RenderStats>(IPC.stats, callback)
}

contextBridge.exposeInMainWorld('api', api)
