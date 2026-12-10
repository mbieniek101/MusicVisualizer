/**
 * The MusicSuite bridge: listens for OSC on 127.0.0.1:9001 and forwards every
 * message to the output window.
 *
 *   MusicSuite sensors / engine ──UDP 9001──▶ main ──musicsuite:event──▶ output
 *
 * Only the output window gets these: it's the one drawing, and it applies the
 * latest value each frame. Bound to 127.0.0.1 so nothing off this machine can
 * reach it.
 */
import dgram from 'node:dgram'
import type { BrowserWindow } from 'electron'
import { IPC } from '../shared/ipc'
import { MUSICSUITE_PORT, type MsEvent, type OscArg } from '../shared/musicSuite'
import { decodePacket, type RawOscArg } from './osc'

export function startMusicSuiteBridge(output: BrowserWindow, port = MUSICSUITE_PORT): dgram.Socket {
  const sock = dgram.createSocket('udp4')

  sock.on('message', (buf) => {
    // Stamp arrival once per packet, before decoding, so the time is as close
    // to the network as we can get it.
    const receivedMs = Date.now()
    for (const m of decodePacket(buf)) {
      const event: MsEvent = { address: m.address, args: m.args.map(toPlain), receivedMs }
      // (The window may be closing as the app quits.)
      if (!output.isDestroyed()) output.webContents.send(IPC.musicSuiteEvent, event)
    }
  })

  // Most likely cause: something else (a second copy of the app?) already has the port.
  // The visuals keep running; the Stats panel will just show no sense data.
  sock.on('error', (err) => console.error(`[musicsuite] OSC bridge error: ${err.message}`))

  sock.bind(port, '127.0.0.1', () =>
    console.log(`[musicsuite] listening for OSC on 127.0.0.1:${port}`)
  )
  return sock
}

/** IPC can't carry bigint; see OscArg in shared/musicSuite.ts. */
function toPlain(a: RawOscArg): OscArg {
  return typeof a === 'bigint' ? Number(a) : a
}
