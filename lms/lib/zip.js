/**
 * A dependency-free ZIP reader, just enough to open the Office Open XML files
 * (`.docx`, `.xlsx`, `.pptx`) that Blackboard distributes as course notes.
 * @module cpce-lms/zip
 */

import { inflateRawSync, inflateSync } from 'node:zlib'

/** A stored (method 0) or deflated (method 8) entry, raw-deflated. */
const SUPPORTED_METHODS = new Set([0, 8])

/**
 * Read a ZIP buffer into named entries.
 *
 * @param bytes - the whole ZIP buffer.
 * @returns a Map of entry name to its decompressed Buffer.
 */
export function readZip(bytes) {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)
  const text = buf.toString('latin1')
  const entries = new Map()

  let offset = text.lastIndexOf('PK\x05\x06')
  if (offset < 0) throw new Error('Not a ZIP archive (missing end-of-central-directory).')
  const count = buf.readUInt16LE(offset + 10)
  let central = buf.readUInt32LE(offset + 16)
  const local = new Map()

  for (let index = 0; index < count; index += 1) {
    if (buf.toString('latin1', central, central + 4) !== 'PK\x01\x02') break
    const method = buf.readUInt16LE(central + 10)
    const compressedSize = buf.readUInt32LE(central + 20)
    const uncompressedSize = buf.readUInt32LE(central + 24)
    const nameLength = buf.readUInt16LE(central + 28)
    const extraLength = buf.readUInt16LE(central + 30)
    const commentLength = buf.readUInt16LE(central + 32)
    const localOffset = buf.readUInt32LE(central + 42)
    const name = buf.toString('utf8', central + 46, central + 46 + nameLength)
    if (!local.has(name)) local.set(name, { method, compressedSize, uncompressedSize, localOffset })
    central += 46 + nameLength + extraLength + commentLength
  }

  for (const [name, info] of local) {
    if (name.endsWith('/')) continue
    if (!SUPPORTED_METHODS.has(info.method)) continue
    const localHeader = info.localOffset
    if (buf.toString('latin1', localHeader, localHeader + 4) !== 'PK\x03\x04') continue
    const localNameLength = buf.readUInt16LE(localHeader + 26)
    const localExtraLength = buf.readUInt16LE(localHeader + 28)
    const dataStart = localHeader + 30 + localNameLength + localExtraLength
    const raw = buf.subarray(dataStart, dataStart + info.compressedSize)
    let data
    try {
      data = info.method === 0 ? Buffer.from(raw) : inflateRawSync(raw)
    } catch {
      try {
        data = info.method === 0 ? Buffer.from(raw) : inflateSync(raw)
      } catch {
        continue
      }
    }
    entries.set(name, data)
  }
  return entries
}
