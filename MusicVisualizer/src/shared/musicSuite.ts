/**
 * MusicSuite messages as the visualizer sees them.
 *
 * MusicSuite (the Rust engine and the Python camera/pose sensors) sends OSC
 * over UDP to 127.0.0.1:9001. The main process decodes each message and
 * forwards it to the output window as an `MsEvent` (see main/musicSuite.ts).
 * The full list of addresses is in MusicSuite's docs/PROTOCOL.md; the ones we
 * expect today:
 *
 *   /sense/hand/left, /sense/hand/right, /sense/body/center   t_us x y [conf]
 *   /sense/energy                                             t_us value
 *   /sense/presence                                           t_us present
 *   /clock/beat                                               beat bar bpm
 *   /visual/cue                                               "root" n | "layer" n on
 *   /visual/slate                                             (no args)
 *
 * Like shared/ipc.ts, this file is imported by main AND renderer, so it holds
 * only constants, types and pure functions: no Node or DOM APIs.
 */

/** The UDP port MusicSuite sends visualizer messages to. */
export const MUSICSUITE_PORT = 9001

/**
 * One OSC argument after it has crossed IPC. 64-bit integers ('h') arrive as
 * plain numbers: IPC can't carry bigint, and a microsecond timestamp stays
 * exact in a double until the year 2255.
 */
export type OscArg = number | string | boolean | null

export interface MsEvent {
  /** e.g. "/sense/hand/right", "/clock/beat", "/visual/cue", "/visual/slate" */
  address: string
  args: OscArg[]
  /** Wall clock (Date.now(), ms since the Unix epoch) when main received the packet. */
  receivedMs: number
}

/**
 * Capture time of a /sense/* message in ms since the Unix epoch, or null for
 * any other message. Every sense message starts with `t_us`: the moment the
 * camera frame was grabbed, in microseconds since the epoch. Python's
 * time.time_ns() and JavaScript's Date.now() read the same system clock, so
 * the two can be subtracted directly.
 */
export function senseCaptureMs(e: MsEvent): number | null {
  if (!e.address.startsWith('/sense/')) return null
  const t = e.args[0]
  return typeof t === 'number' && Number.isFinite(t) ? t / 1000 : null
}

/**
 * How old a /sense/* message is: `nowMs` minus its capture time, or null for
 * any other message. Call it with the time right after the frame that used the
 * message was drawn to get camera → pixels latency.
 */
export function senseLatencyMs(e: MsEvent, nowMs: number = Date.now()): number | null {
  const captured = senseCaptureMs(e)
  return captured === null ? null : nowMs - captured
}

/** Camera → pixels latency over the last stats window (about a second). */
export interface SenseLatencyStats {
  /** Sense messages received in the window. */
  messages: number
  /** Frames drawn with fresh sense data; each one is a latency sample. */
  samples: number
  /** Camera frame captured → visualizer frame submitted, ms. */
  avgMs: number
  p95Ms: number
  maxMs: number
  /**
   * Camera frame captured → main process received the OSC packet, ms (average).
   * The rest of avgMs is IPC to the output window plus waiting for the next frame.
   */
  toAppAvgMs: number
}
