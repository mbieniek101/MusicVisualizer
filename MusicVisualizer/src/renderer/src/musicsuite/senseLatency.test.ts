import { describe, expect, it } from 'vitest'
import { SenseLatencyMeter } from './senseLatency'
import type { MsEvent } from '../../../shared/musicSuite'

/** A /sense/hand/right message captured at `captureMs`, received at `receivedMs`. */
function hand(captureMs: number, receivedMs = captureMs + 5): MsEvent {
  return { address: '/sense/hand/right', args: [captureMs * 1000, 0.5, 0.5, 0.9], receivedMs }
}

describe('SenseLatencyMeter', () => {
  it('reports nothing without sense data', () => {
    const m = new SenseLatencyMeter()
    m.noteEvent({ address: '/clock/beat', args: [1, 0, 120], receivedMs: 0 })
    m.frameDrawn(1000)
    expect(m.takeStats()).toBeNull()
  })

  it('measures capture → frame drawn', () => {
    const m = new SenseLatencyMeter()
    m.noteEvent(hand(1000, 1008))
    m.frameDrawn(1040)
    const s = m.takeStats()!
    expect(s.samples).toBe(1)
    expect(s.avgMs).toBe(40)
    expect(s.toAppAvgMs).toBe(8)
  })

  it('uses only the newest message between two frames', () => {
    const m = new SenseLatencyMeter()
    m.noteEvent(hand(1000))
    m.noteEvent(hand(1033))
    m.frameDrawn(1050)
    const s = m.takeStats()!
    expect(s.messages).toBe(2)
    expect(s.samples).toBe(1)
    expect(s.avgMs).toBe(17)
  })

  it('does not count frames drawn with stale data', () => {
    const m = new SenseLatencyMeter()
    m.noteEvent(hand(1000))
    m.frameDrawn(1020)
    m.frameDrawn(1036) // no new data: not a sample
    expect(m.takeStats()!.samples).toBe(1)
  })

  it('computes p95 and max, then resets', () => {
    const m = new SenseLatencyMeter()
    for (let i = 1; i <= 20; i++) {
      m.noteEvent(hand(0))
      m.frameDrawn(i) // latencies 1..20 ms
    }
    const s = m.takeStats()!
    expect(s.p95Ms).toBe(19)
    expect(s.maxMs).toBe(20)
    expect(s.avgMs).toBe(10.5)
    expect(m.takeStats()).toBeNull()
  })
})
