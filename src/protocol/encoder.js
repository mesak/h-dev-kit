/**
 * Binary encoding utilities for Jensen protocol.
 * All multi-byte values use big-endian byte order.
 *
 * @module protocol/encoder
 */

export function encodeByte(value) {
  return value & 0xFF;
}

/** Encode 16-bit big-endian. @returns {Uint8Array} */
export function encodeU16BE(value) {
  return new Uint8Array([(value >> 8) & 0xFF, value & 0xFF]);
}

/** Encode 32-bit big-endian. @returns {Uint8Array} */
export function encodeU32BE(value) {
  return new Uint8Array([
    (value >> 24) & 0xFF,
    (value >> 16) & 0xFF,
    (value >> 8) & 0xFF,
    value & 0xFF,
  ]);
}

/** Encode string as UTF-8 bytes. @returns {Uint8Array} */
export function encodeString(str) {
  return new TextEncoder().encode(str);
}

/**
 * Encode a MAC address string (AA-BB-CC-DD-EE-FF) to 6 bytes.
 * @param {string} mac
 * @returns {Uint8Array}
 */
export function encodeMACAddress(mac) {
  const parts = mac.split('-');
  if (parts.length !== 6) throw new Error('Invalid MAC format (expected AA-BB-CC-DD-EE-FF)');
  const buf = new Uint8Array(6);
  for (let i = 0; i < 6; i++) {
    const b = parseInt(parts[i], 16);
    if (isNaN(b) || b < 0 || b > 255) throw new Error(`Invalid MAC byte: ${parts[i]}`);
    buf[i] = b;
  }
  return buf;
}

/**
 * Encode frame header (0x12 0x34).
 * @returns {Uint8Array}
 */
export function encodeFrameHeader() {
  return new Uint8Array([0x12, 0x34]);
}

/**
 * Combine multiple Uint8Arrays into one.
 * @param  {...Uint8Array} arrays
 * @returns {Uint8Array}
 */
export function concatBuffers(...arrays) {
  const total = arrays.reduce((s, a) => s + (a ? a.length : 0), 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    if (a && a.length > 0) {
      result.set(a, offset);
      offset += a.length;
    }
  }
  return result;
}

/**
 * Encode a complete protocol frame.
 * @param {number} commandId
 * @param {number} sequence
 * @param {Uint8Array} [body=new Uint8Array(0)]
 * @returns {Uint8Array}
 */
export function encodeFrame(commandId, sequence, body = new Uint8Array(0)) {
  return concatBuffers(
    encodeFrameHeader(),
    encodeU16BE(commandId),
    encodeU32BE(sequence),
    encodeU32BE(body.length),
    body,
  );
}
