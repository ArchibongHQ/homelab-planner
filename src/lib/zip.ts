/**
 * Minimal ZIP writer (STORE method — no compression) plus CRC-32.
 *
 * Kept dependency-free on purpose: the GitOps export is generated
 * client-side, offline, with nothing to install. Dates are fixed to
 * 1980-01-01 so the same plan always produces byte-identical output.
 */

// CRC-32 (IEEE 802.3) table, built once.
const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

export interface ZipEntry {
  content: string
  path: string
}

function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

function u16(view: DataView, offset: number, value: number): void {
  view.setUint16(offset, value, true)
}

function u32(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, value, true)
}

/**
 * Build a ZIP archive from path → content pairs. Paths are sorted so the
 * output is deterministic; duplicate paths throw instead of silently
 * overwriting.
 */
export function buildZip(entries: ZipEntry[]): Uint8Array {
  const sorted = [...entries].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  const seen = new Set<string>()
  for (const entry of sorted) {
    if (seen.has(entry.path)) throw new Error(`duplicate zip path: ${entry.path}`)
    if (entry.path.startsWith('/') || entry.path.includes('..')) {
      throw new Error(`unsafe zip path: ${entry.path}`)
    }
    seen.add(entry.path)
  }

  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  let offset = 0

  for (const entry of sorted) {
    const name = utf8(entry.path)
    const data = utf8(entry.content)
    const crc = crc32(data)

    const local = new Uint8Array(30 + name.length)
    const lv = new DataView(local.buffer)
    u32(lv, 0, 0x04034b50) // local file header signature
    u16(lv, 4, 20) // version needed
    u16(lv, 6, 0x0800) // flags: UTF-8 filenames
    u16(lv, 8, 0) // method: STORE
    u16(lv, 10, 0) // time (fixed)
    u16(lv, 12, 0x0021) // date: 1980-01-01
    u32(lv, 14, crc)
    u32(lv, 18, data.length)
    u32(lv, 22, data.length)
    u16(lv, 26, name.length)
    u16(lv, 28, 0)
    local.set(name, 30)
    localParts.push(local, data)

    const central = new Uint8Array(46 + name.length)
    const cv = new DataView(central.buffer)
    u32(cv, 0, 0x02014b50) // central directory signature
    u16(cv, 4, 20) // version made by
    u16(cv, 6, 20) // version needed
    u16(cv, 8, 0x0800)
    u16(cv, 10, 0)
    u16(cv, 12, 0)
    u16(cv, 14, 0x0021)
    u32(cv, 16, crc)
    u32(cv, 20, data.length)
    u32(cv, 24, data.length)
    u16(cv, 28, name.length)
    u16(cv, 30, 0) // extra
    u16(cv, 32, 0) // comment
    u16(cv, 34, 0) // disk
    u16(cv, 36, 0) // internal attrs
    u32(cv, 38, 0) // external attrs
    u32(cv, 42, offset) // local header offset
    central.set(name, 46)
    centralParts.push(central)

    offset += local.length + data.length
  }

  const cdSize = centralParts.reduce((sum, part) => sum + part.length, 0)
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  u32(ev, 0, 0x06054b50) // end of central directory
  u16(ev, 4, 0)
  u16(ev, 6, 0)
  u16(ev, 8, sorted.length)
  u16(ev, 10, sorted.length)
  u32(ev, 12, cdSize)
  u32(ev, 16, offset)
  u16(ev, 20, 0)

  const total = offset + cdSize + end.length
  const out = new Uint8Array(total)
  let at = 0
  for (const part of [...localParts, ...centralParts, end]) {
    out.set(part, at)
    at += part.length
  }
  return out
}

/** Read the central directory back: entry count + file names, for tests. */
export function listZipNames(zip: Uint8Array): string[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
  // End-of-central-directory record is the last 22 bytes (no comment).
  const eocd = zip.length - 22
  if (view.getUint32(eocd, true) !== 0x06054b50) throw new Error('not a zip file')
  const count = view.getUint16(eocd + 10, true)
  const cdOffset = view.getUint32(eocd + 16, true)
  const names: string[] = []
  let at = cdOffset
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('bad central directory')
    const nameLen = view.getUint16(at + 28, true)
    const extraLen = view.getUint16(at + 30, true)
    const commentLen = view.getUint16(at + 32, true)
    const nameBytes = zip.slice(at + 46, at + 46 + nameLen)
    names.push(new TextDecoder().decode(nameBytes))
    at += 46 + nameLen + extraLen + commentLen
  }
  return names
}
