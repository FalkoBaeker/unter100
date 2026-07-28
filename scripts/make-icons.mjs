// Erzeugt die PWA-Icons als PNG, ohne Bildbibliothek: RGBA-Raster, deflate,
// PNG-Chunks von Hand. Motiv ist das, worum es geht – eine fallende Kurve, die
// die Ziellinie unterschreitet.
//
// Aufruf: node scripts/make-icons.mjs

import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons')

const BG = [0x12, 0x10, 0x0e]
const GREEN = [0x7b, 0xd8, 0x8f]
const TARGET = [0x7b, 0xd8, 0x8f]

// ---------- PNG ----------

const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c
  }
  return table
})()

function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function encodePng(size, rgba) {
  const stride = size * 4
  const raw = Buffer.alloc((stride + 1) * size)
  for (let y = 0; y < size; y += 1) {
    raw[y * (stride + 1)] = 0 // Filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ---------- Zeichnen ----------

function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax
  const dy = by - ay
  const lengthSq = dx * dx + dy * dy
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq))
  const cx = ax + t * dx
  const cy = ay + t * dy
  return Math.hypot(px - cx, py - cy)
}

function blend(target, offset, color, alpha) {
  for (let i = 0; i < 3; i += 1) {
    target[offset + i] = Math.round(target[offset + i] * (1 - alpha) + color[i] * alpha)
  }
  target[offset + 3] = 255
}

/** `inset` ist der Anteil Rand – maskable Icons brauchen mehr Luft. */
function drawIcon(size, inset) {
  const rgba = Buffer.alloc(size * size * 4)
  for (let i = 0; i < size * size; i += 1) {
    rgba[i * 4] = BG[0]
    rgba[i * 4 + 1] = BG[1]
    rgba[i * 4 + 2] = BG[2]
    rgba[i * 4 + 3] = 255
  }

  const pad = size * inset
  const span = size - pad * 2
  const at = (fx, fy) => [pad + fx * span, pad + fy * span]

  // Fallende Kurve, die die Ziellinie kreuzt.
  const curve = [at(0, 0.16), at(0.3, 0.36), at(0.58, 0.42), at(0.82, 0.72), at(1, 0.86)]
  const stroke = size * 0.075
  const targetY = pad + 0.66 * span
  const targetStroke = size * 0.022

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const px = x + 0.5
      const py = y + 0.5
      const offset = (y * size + x) * 4

      // gestrichelte Ziellinie
      if (px >= pad && px <= pad + span) {
        const dashOn = Math.floor((px - pad) / (size * 0.055)) % 2 === 0
        if (dashOn) {
          const d = Math.abs(py - targetY)
          const a = Math.max(0, Math.min(1, (targetStroke / 2 - d) / 1.2 + 0.5))
          if (a > 0) blend(rgba, offset, TARGET, a * 0.42)
        }
      }

      let best = Infinity
      for (let i = 0; i < curve.length - 1; i += 1) {
        const [ax, ay] = curve[i]
        const [bx, by] = curve[i + 1]
        best = Math.min(best, distanceToSegment(px, py, ax, ay, bx, by))
      }
      const alpha = Math.max(0, Math.min(1, (stroke / 2 - best) / 1.4 + 0.5))
      if (alpha > 0) blend(rgba, offset, GREEN, alpha)
    }
  }

  return encodePng(size, rgba)
}

mkdirSync(OUT, { recursive: true })

const targets = [
  ['icon-192.png', 192, 0.18],
  ['icon-512.png', 512, 0.18],
  ['icon-maskable-512.png', 512, 0.28],
  ['apple-touch-icon.png', 180, 0.18],
]

for (const [name, size, inset] of targets) {
  writeFileSync(join(OUT, name), drawIcon(size, inset))
  console.log('geschrieben:', name, `${size}px`)
}
