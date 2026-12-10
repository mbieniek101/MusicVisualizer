/**
 * A tiny OSC 1.0 decoder: just enough for MusicSuite's messages.
 *
 * OSC is a simple binary format. A message is:
 *
 *   address  "/sense/hand/right\0"   null-terminated, padded to a multiple of 4 bytes
 *   tags     ",hff\0"                one letter per argument, same padding
 *   args     big-endian values, one per tag
 *
 * A bundle is "#bundle\0", an 8-byte time tag, then (size, packet) pairs where
 * each packet is a message or another bundle. Written by hand rather than
 * pulled from npm so there's nothing extra between the camera and the pixels.
 */

/** Before IPC: 'h' (int64) is still a bigint here. */
export type RawOscArg = number | bigint | string | boolean | null

export interface OscMessage {
  address: string
  args: RawOscArg[]
}

/** Decode a UDP packet into its messages. A malformed packet yields none. */
export function decodePacket(buf: Buffer): OscMessage[] {
  try {
    return decode(buf)
  } catch {
    return []
  }
}

function decode(buf: Buffer): OscMessage[] {
  if (buf.length >= 8 && buf.toString('ascii', 0, 8) === '#bundle\0') {
    const out: OscMessage[] = []
    let off = 16 // "#bundle\0" + 8-byte time tag (ignored: we act on arrival)
    while (off + 4 <= buf.length) {
      const size = buf.readInt32BE(off)
      off += 4
      if (size < 0 || off + size > buf.length) throw new Error('bundle element overruns packet')
      out.push(...decode(buf.subarray(off, off + size)))
      off += size
    }
    return out
  }
  return [decodeMessage(buf)]
}

/** Read a null-terminated string; returns it and the offset after its padding. */
function readString(buf: Buffer, off: number): [string, number] {
  const end = buf.indexOf(0, off)
  if (end < 0) throw new Error('unterminated string')
  const s = buf.toString('utf8', off, end)
  return [s, (end + 4) & ~3] // skip the terminator and pad to 4 bytes
}

function decodeMessage(buf: Buffer): OscMessage {
  const [address, afterAddress] = readString(buf, 0)
  if (!address.startsWith('/')) throw new Error('not an OSC message')
  // Very old OSC senders omit the type tags entirely; treat that as no arguments.
  if (afterAddress >= buf.length) return { address, args: [] }

  const [tags, afterTags] = readString(buf, afterAddress)
  if (!tags.startsWith(',')) throw new Error('missing type tags')

  let off = afterTags
  const args: RawOscArg[] = []
  for (const t of tags.slice(1)) {
    switch (t) {
      case 'i':
        args.push(buf.readInt32BE(off))
        off += 4
        break
      case 'f':
        args.push(buf.readFloatBE(off))
        off += 4
        break
      case 'h':
        args.push(buf.readBigInt64BE(off))
        off += 8
        break
      case 'd':
        args.push(buf.readDoubleBE(off))
        off += 8
        break
      case 's': {
        const [s, next] = readString(buf, off)
        args.push(s)
        off = next
        break
      }
      case 'T':
        args.push(true)
        break
      case 'F':
        args.push(false)
        break
      case 'N':
        args.push(null)
        break
      default:
        throw new Error(`unsupported OSC type '${t}'`)
    }
  }
  return { address, args }
}
