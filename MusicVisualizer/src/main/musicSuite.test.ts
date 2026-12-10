import dgram from 'node:dgram'
import { describe, expect, it, vi } from 'vitest'
import type { BrowserWindow } from 'electron'
import { IPC } from '../shared/ipc'
import type { MsEvent } from '../shared/musicSuite'

import { startMusicSuiteBridge } from './musicSuite'

/** A stand-in for the output window that records what it was sent. */
function fakeWindow(): { win: BrowserWindow; sent: [string, MsEvent][] } {
  const sent: [string, MsEvent][] = []
  const win = {
    isDestroyed: () => false,
    webContents: { send: (channel: string, payload: MsEvent) => sent.push([channel, payload]) }
  } as unknown as BrowserWindow
  return { win, sent }
}

describe('startMusicSuiteBridge', () => {
  it('forwards a real UDP OSC packet to the output window', async () => {
    const { win, sent } = fakeWindow()
    const bridge = startMusicSuiteBridge(win, 0) // port 0: any free port
    await new Promise<void>((resolve) => bridge.once('listening', resolve))
    const { port } = bridge.address()

    // /sense/energy ,hf  t_us=1_765_000_000_000_000  value=0.5
    const packet = Buffer.alloc(32)
    packet.write('/sense/energy', 0)
    packet.write(',hf', 16)
    packet.writeBigInt64BE(1_765_000_000_000_000n, 20)
    packet.writeFloatBE(0.5, 28)

    const sender = dgram.createSocket('udp4')
    sender.send(packet, port, '127.0.0.1')
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    sender.close()
    bridge.close()

    const [channel, event] = sent[0]
    expect(channel).toBe(IPC.musicSuiteEvent)
    expect(event.address).toBe('/sense/energy')
    // The int64 timestamp arrives as a plain number, safe to send over IPC.
    expect(event.args).toEqual([1_765_000_000_000_000, 0.5])
    expect(typeof event.receivedMs).toBe('number')
  })
})
