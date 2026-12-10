import { describe, expect, it } from 'vitest'
import { decodePacket } from './osc'

// ---- a minimal OSC encoder, only for building test packets ----------------
function str(s: string): Buffer {
  const raw = Buffer.from(s + '\0', 'utf8')
  return Buffer.concat([raw, Buffer.alloc((4 - (raw.length % 4)) % 4)])
}
function message(address: string, tags: string, ...args: Buffer[]): Buffer {
  return Buffer.concat([str(address), str(',' + tags), ...args])
}
function int64(v: bigint): Buffer {
  const b = Buffer.alloc(8)
  b.writeBigInt64BE(v)
  return b
}
function float32(v: number): Buffer {
  const b = Buffer.alloc(4)
  b.writeFloatBE(v)
  return b
}
function int32(v: number): Buffer {
  const b = Buffer.alloc(4)
  b.writeInt32BE(v)
  return b
}
function bundle(...packets: Buffer[]): Buffer {
  return Buffer.concat([
    str('#bundle'),
    Buffer.alloc(8), // time tag
    ...packets.flatMap((p) => [int32(p.length), p])
  ])
}

describe('decodePacket', () => {
  it('decodes a sense message like MusicSuite sends it', () => {
    const t = 1_765_000_000_123_456n
    const [m] = decodePacket(
      message('/sense/hand/right', 'hfff', int64(t), float32(0.25), float32(0.75), float32(1))
    )
    expect(m.address).toBe('/sense/hand/right')
    expect(m.args[0]).toBe(t)
    expect(m.args.slice(1)).toEqual([0.25, 0.75, 1])
  })

  it('decodes strings, ints and booleans', () => {
    const [m] = decodePacket(message('/visual/cue', 'siT', str('layer'), int32(1)))
    expect(m.args).toEqual(['layer', 1, true])
  })

  it('decodes a message with no arguments', () => {
    expect(decodePacket(message('/visual/slate', ''))).toEqual([
      { address: '/visual/slate', args: [] }
    ])
  })

  it('decodes every message in a bundle', () => {
    const out = decodePacket(
      bundle(
        message('/clock/beat', 'iif', int32(3), int32(1), float32(96)),
        message('/visual/slate', '')
      )
    )
    expect(out.map((m) => m.address)).toEqual(['/clock/beat', '/visual/slate'])
    expect(out[0].args).toEqual([3, 1, 96])
  })

  it('ignores malformed packets instead of throwing', () => {
    expect(decodePacket(Buffer.from('garbage'))).toEqual([])
    const truncated = message('/sense/energy', 'hf', int64(1n), float32(0.5)).subarray(0, 24)
    expect(decodePacket(truncated)).toEqual([])
    expect(decodePacket(message('/x', 'q'))).toEqual([])
  })
})
