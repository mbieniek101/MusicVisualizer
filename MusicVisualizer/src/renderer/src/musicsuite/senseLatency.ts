/**
 * Measures camera → pixels latency for MusicSuite's sense data.
 *
 * Each sense message carries the moment its camera frame was captured. When a
 * frame of ours is drawn using fresh sense data, "now minus capture time" is
 * how long your movement took to reach the screen. Use it like this:
 *
 *   onMusicSuiteEvent(e)  → meter.noteEvent(e)        whenever a message arrives
 *   after scene.render()  → meter.frameDrawn(Date.now())
 *   once a second         → meter.takeStats()          for the Stats panel
 *
 * Only the NEWEST capture time between two frames counts: older messages that
 * arrived in the same gap were superseded before anything was drawn from them.
 *
 * What it does NOT include: after we submit a frame, the GPU still has to
 * finish it and the compositor waits for the display's next refresh, then the
 * projector adds its own input lag. That's roughly one more refresh interval
 * (~17 ms at 60 Hz) plus whatever the projector does, which only a camera
 * pointed at the wall can measure.
 *
 * Pure logic with no DOM access, so it's tested in senseLatency.test.ts.
 */
import { senseCaptureMs, type MsEvent, type SenseLatencyStats } from '../../../shared/musicSuite'

export class SenseLatencyMeter {
  /** Newest capture time (ms) since the last drawn frame, or null if nothing new. */
  private pendingCaptureMs: number | null = null
  /** Camera → pixels samples (ms) in the current stats window. */
  private samples: number[] = []
  private messages = 0
  private toAppTotalMs = 0

  /** Call for every MusicSuite message as it arrives. Non-sense messages are ignored. */
  noteEvent(e: MsEvent): void {
    const captured = senseCaptureMs(e)
    if (captured === null) return
    this.messages++
    this.toAppTotalMs += e.receivedMs - captured
    if (this.pendingCaptureMs === null || captured > this.pendingCaptureMs) {
      this.pendingCaptureMs = captured
    }
  }

  /** Call right after a frame has been submitted, with Date.now(). */
  frameDrawn(nowMs: number): void {
    if (this.pendingCaptureMs === null) return
    this.samples.push(nowMs - this.pendingCaptureMs)
    this.pendingCaptureMs = null
  }

  /** Summarize the window since the last call and start a new one. Null if no sense data came in. */
  takeStats(): SenseLatencyStats | null {
    const { samples, messages } = this
    const toAppAvgMs = messages > 0 ? this.toAppTotalMs / messages : 0
    this.samples = []
    this.messages = 0
    this.toAppTotalMs = 0
    if (samples.length === 0) return null

    const sorted = [...samples].sort((a, b) => a - b)
    const sum = sorted.reduce((acc, v) => acc + v, 0)
    return {
      messages,
      samples: sorted.length,
      avgMs: sum / sorted.length,
      // Nearest-rank 95th percentile: the sample that 95% of the others are at or below.
      p95Ms: sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)],
      maxMs: sorted[sorted.length - 1],
      toAppAvgMs
    }
  }
}
