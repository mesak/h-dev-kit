/**
 * @file encoder.js
 * @description Message encoding utilities for Jensen device communication protocol
 * Handles encoding of command data into binary format with proper serialization
 */

/**
 * Encodes a single byte value
 * @param {number} value - Value to encode (0-255)
 * @returns {number} Encoded byte value
 */
function encodeByte(value) {
  return value & 0xFF;
}

/**
 * Encodes a 16-bit big-endian value
 * @param {number} value - Value to encode
 * @returns {Uint8Array} 2-byte encoded value
 */
function encodeU16BE(value) {
  const buffer = new Uint8Array(2);
  buffer[0] = (value >> 8) & 0xFF;
  buffer[1] = value & 0xFF;
  return buffer;
}

/**
 * Encodes a 32-bit big-endian value
 * @param {number} value - Value to encode
 * @returns {Uint8Array} 4-byte encoded value
 */
function encodeU32BE(value) {
  const buffer = new Uint8Array(4);
  buffer[0] = (value >> 24) & 0xFF;
  buffer[1] = (value >> 16) & 0xFF;
  buffer[2] = (value >> 8) & 0xFF;
  buffer[3] = value & 0xFF;
  return buffer;
}

/**
 * Encodes a string to UTF-8 bytes
 * @param {string} str - String to encode
 * @returns {Uint8Array} UTF-8 encoded bytes
 */
function encodeString(str) {
  const encoder = new TextEncoder();
  return encoder.encode(str);
}

/**
 * Encodes a MAC address string to 6 bytes
 * Format: "AA-BB-CC-DD-EE-FF"
 * @param {string} macAddress - MAC address string
 * @returns {Uint8Array} 6-byte MAC address
 * @throws {Error} If MAC address format is invalid
 */
function encodeMACAddress(macAddress) {
  const parts = macAddress.split('-');
  if (parts.length !== 6) {
    throw new Error('Invalid MAC address format. Expected: AA-BB-CC-DD-EE-FF');
  }

  const buffer = new Uint8Array(6);
  for (let i = 0; i < 6; i++) {
    const byte = parseInt(parts[i], 16);
    if (isNaN(byte) || byte < 0 || byte > 255) {
      throw new Error(`Invalid MAC address byte: ${parts[i]}`);
    }
    buffer[i] = byte;
  }
  return buffer;
}

/**
 * Encodes a BCD (Binary Coded Decimal) date/time string
 * Format: YYYYMMDDHHMMSS
 * @param {string} bcdString - BCD date/time string
 * @returns {Uint8Array} BCD encoded bytes (7 bytes for date+time)
 */
function encodeBCD(bcdString) {
  if (bcdString.length < 14) {
    throw new Error('BCD string must be at least 14 characters (YYYYMMDDHHMMSS)');
  }

  // Take only MMDDHHMMSS (10 characters, 5 bytes)
  // or YYYYMMDDHHMMSS (14 characters, 7 bytes)
  const useFullDate = bcdString.length === 14;
  const length = useFullDate ? 7 : 5;
  const buffer = new Uint8Array(length);

  let offset = useFullDate ? 0 : 4; // Skip year if not using full date
  let bufIdx = 0;

  for (let i = offset; i < bcdString.length; i += 2) {
    const high = parseInt(bcdString[i], 10) & 0x0F;
    const low = parseInt(bcdString[i + 1], 10) & 0x0F;
    buffer[bufIdx++] = (high << 4) | low;
  }

  return buffer;
}

/**
 * Encodes array of key-value pairs
 * @param {Array<{key: string, value: any}>} pairs - Key-value pairs
 * @param {Function} valueEncoder - Function to encode values
 * @returns {Uint8Array} Encoded data
 */
function encodeKeyValuePairs(pairs, valueEncoder) {
  const buffers = [];

  for (const pair of pairs) {
    const keyBytes = encodeString(pair.key);
    const valueBytes = valueEncoder(pair.value);

    // Length prefix for key
    buffers.push(new Uint8Array([keyBytes.length]));
    buffers.push(keyBytes);
    buffers.push(valueBytes);
  }

  // Concatenate all buffers
  const totalLength = buffers.reduce((sum, buf) => sum + buf.length, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;

  for (const buffer of buffers) {
    result.set(buffer, offset);
    offset += buffer.length;
  }

  return result;
}

/**
 * Encodes a command body with variable length encoding
 * @param {Array} data - Array of data elements
 * @returns {Uint8Array} Encoded body
 */
function encodeCommandBody(data) {
  if (!data || data.length === 0) {
    return new Uint8Array(0);
  }

  const buffer = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) {
    buffer[i] = data[i] & 0xFF;
  }
  return buffer;
}

/**
 * Encodes header with frame markers
 * @returns {Uint8Array} Header bytes (0x12, 0x34)
 */
function encodeFrameHeader() {
  return new Uint8Array([0x12, 0x34]);
}

/**
 * Encodes command ID
 * @param {number} commandId - Command ID
 * @returns {Uint8Array} 2-byte command ID
 */
function encodeCommandId(commandId) {
  return encodeU16BE(commandId);
}

/**
 * Encodes sequence number
 * @param {number} sequence - Sequence number
 * @returns {Uint8Array} 4-byte sequence number
 */
function encodeSequence(sequence) {
  return encodeU32BE(sequence);
}

/**
 * Encodes data length field
 * @param {number} length - Data length
 * @returns {Uint8Array} 4-byte length field
 */
function encodeLength(length) {
  return encodeU32BE(length);
}

/**
 * Combines multiple byte arrays into a single array
 * @param {...Uint8Array} arrays - Arrays to combine
 * @returns {Uint8Array} Combined array
 */
function concatBuffers(...arrays) {
  const totalLength = arrays.reduce((sum, arr) => sum + (arr ? arr.length : 0), 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;

  for (const arr of arrays) {
    if (arr && arr.length > 0) {
      result.set(arr, offset);
      offset += arr.length;
    }
  }

  return result;
}

/**
 * Encodes a complete message frame
 * @param {number} commandId - Command ID
 * @param {number} sequence - Sequence number
 * @param {Uint8Array} body - Message body
 * @returns {Uint8Array} Complete encoded frame
 */
function encodeFrame(commandId, sequence, body = new Uint8Array(0)) {
  const header = encodeFrameHeader();
  const cmdId = encodeCommandId(commandId);
  const seq = encodeSequence(sequence);
  const len = encodeLength(body.length);

  return concatBuffers(header, cmdId, seq, len, body);
}

/**
 * Calculates checksum for data (simple sum)
 * @param {Uint8Array} data - Data to checksum
 * @returns {number} Checksum value
 */
function calculateChecksum(data) {
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    sum += data[i];
  }
  return sum & 0xFF;
}

/**
 * Validates frame structure
 * @param {Uint8Array} frame - Frame to validate
 * @returns {boolean} True if frame is valid
 */
function validateFrame(frame) {
  if (!frame || frame.length < 12) {
    return false;
  }

  // Check header
  if (frame[0] !== 0x12 || frame[1] !== 0x34) {
    return false;
  }

  // Parse and validate length
  const bodyLen = ((frame[8] & 0xFF) << 24)
                | ((frame[9] & 0xFF) << 16)
                | ((frame[10] & 0xFF) << 8)
                | (frame[11] & 0xFF);

  const expectedFrameLen = 12 + bodyLen;
  return frame.length === expectedFrameLen;
}

/**
 * Encodes hex string to bytes
 * @param {string} hexString - Hex string (e.g., "AABBCCDD")
 * @returns {Uint8Array} Decoded bytes
 * @throws {Error} If hex string format is invalid
 */
function encodeHexString(hexString) {
  if (hexString.length % 2 !== 0) {
    throw new Error('Hex string must have even number of characters');
  }

  const buffer = new Uint8Array(hexString.length / 2);
  for (let i = 0; i < hexString.length; i += 2) {
    const byte = parseInt(hexString.substr(i, 2), 16);
    if (isNaN(byte)) {
      throw new Error(`Invalid hex character at position ${i}`);
    }
    buffer[i / 2] = byte;
  }
  return buffer;
}

module.exports = {
  encodeByte,
  encodeU16BE,
  encodeU32BE,
  encodeString,
  encodeMACAddress,
  encodeBCD,
  encodeKeyValuePairs,
  encodeCommandBody,
  encodeFrameHeader,
  encodeCommandId,
  encodeSequence,
  encodeLength,
  concatBuffers,
  encodeFrame,
  calculateChecksum,
  validateFrame,
  encodeHexString
};
