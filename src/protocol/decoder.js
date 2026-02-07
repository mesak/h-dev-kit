/**
 * Binary decoding utilities for Jensen protocol.
 * All multi-byte values use big-endian byte order.
 *
 * @module protocol/decoder
 */

export function decodeByte(value) {
  return value & 0xFF;
}

/** Decode 16-bit big-endian value. */
export function decodeU16BE(buffer, offset = 0) {
  if (!buffer || buffer.length < offset + 2) throw new Error('Buffer too small for U16');
  return ((buffer[offset] & 0xFF) << 8) | (buffer[offset + 1] & 0xFF);
}

/** Decode 32-bit big-endian value. */
export function decodeU32BE(buffer, offset = 0) {
  if (!buffer || buffer.length < offset + 4) throw new Error('Buffer too small for U32');
  return (
    (((buffer[offset] & 0xFF) << 24) |
    ((buffer[offset + 1] & 0xFF) << 16) |
    ((buffer[offset + 2] & 0xFF) << 8) |
    (buffer[offset + 3] & 0xFF)) >>> 0
  );
}

/** Decode UTF-8 bytes to string. */
export function decodeString(buffer, offset = 0, length = buffer.length - offset) {
  return new TextDecoder('utf-8').decode(buffer.slice(offset, offset + length));
}

/** Read a null-terminated string from buffer (up to maxLength). */
export function readNullTerminatedString(buffer, offset, maxLength) {
  let str = '';
  for (let i = 0; i < maxLength && offset + i < buffer.length; i++) {
    if (buffer[offset + i] === 0) break;
    str += String.fromCharCode(buffer[offset + i]);
  }
  return str;
}

/**
 * Decode a MAC address from 6 bytes → "AA-BB-CC-DD-EE-FF".
 * @param {Uint8Array} buffer
 * @param {number} [offset=0]
 * @returns {string}
 */
export function decodeMACAddress(buffer, offset = 0) {
  if (!buffer || buffer.length < offset + 6) throw new Error('Buffer too small for MAC');
  const parts = [];
  for (let i = 0; i < 6; i++) {
    parts.push(buffer[offset + i].toString(16).toUpperCase().padStart(2, '0'));
  }
  return parts.join('-');
}

/** Validate frame header at offset. */
export function decodeFrameHeader(buffer, offset = 0) {
  if (!buffer || buffer.length < offset + 2) return { valid: false, offset };
  return {
    valid: buffer[offset] === 0x12 && buffer[offset + 1] === 0x34,
    offset: offset + 2,
  };
}

/**
 * Parse a complete frame starting at offset.
 * @param {Uint8Array} buffer
 * @param {number} [offset=0]
 * @returns {Object|null}
 */
export function parseFrame(buffer, offset = 0) {
  if (!buffer || buffer.length < offset + 12) return null;
  try {
    const header = decodeFrameHeader(buffer, offset);
    if (!header.valid) return null;

    const commandId = decodeU16BE(buffer, offset + 2);
    const sequence = decodeU32BE(buffer, offset + 4);
    const bodyLength = decodeU32BE(buffer, offset + 8);
    const totalLen = 12 + bodyLength;

    if (buffer.length < offset + totalLen) return null;

    const body = buffer.slice(offset + 12, offset + 12 + bodyLength);
    return { commandId, sequence, bodyLength, body, frameLength: totalLen, offset };
  } catch {
    return null;
  }
}

/**
 * Scan buffer for next 0x1234 header.
 * @returns {number} offset or -1
 */
export function findNextFrameHeader(buffer, offset = 0) {
  for (let i = offset; i < buffer.length - 1; i++) {
    if (buffer[i] === 0x12 && buffer[i + 1] === 0x34) return i;
  }
  return -1;
}

/**
 * Create a hex dump string for debugging.
 * @param {Uint8Array} data
 * @param {number} [bytesPerLine=16]
 * @returns {string}
 */
export function hexDump(data, bytesPerLine = 16) {
  const lines = [];
  for (let i = 0; i < data.length; i += bytesPerLine) {
    const slice = data.slice(i, i + bytesPerLine);
    const hex = Array.from(slice).map(b => b.toString(16).padStart(2, '0')).join(' ');
    const ascii = Array.from(slice).map(b => (b >= 32 && b <= 126) ? String.fromCharCode(b) : '.').join('');
    lines.push(`${i.toString(16).padStart(8, '0')}  ${hex.padEnd(bytesPerLine * 3)}  ${ascii}`);
  }
  return lines.join('\n');
}
