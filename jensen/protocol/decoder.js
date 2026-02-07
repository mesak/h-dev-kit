/**
 * @file decoder.js
 * @description Message decoding utilities for Jensen device communication protocol
 * Handles parsing of binary data into readable message structures with validation
 */

/**
 * Decodes a single byte value
 * @param {number} value - Byte value to decode
 * @returns {number} Decoded value (0-255)
 */
function decodeByte(value) {
  return value & 0xFF;
}

/**
 * Decodes a 16-bit big-endian value
 * @param {Uint8Array} buffer - Buffer to decode from
 * @param {number} offset - Offset in buffer
 * @returns {number} Decoded 16-bit value
 */
function decodeU16BE(buffer, offset = 0) {
  if (!buffer || buffer.length < offset + 2) {
    throw new Error('Buffer too small for U16 decode');
  }
  return ((buffer[offset] & 0xFF) << 8) | (buffer[offset + 1] & 0xFF);
}

/**
 * Decodes a 32-bit big-endian value
 * @param {Uint8Array} buffer - Buffer to decode from
 * @param {number} offset - Offset in buffer
 * @returns {number} Decoded 32-bit value
 */
function decodeU32BE(buffer, offset = 0) {
  if (!buffer || buffer.length < offset + 4) {
    throw new Error('Buffer too small for U32 decode');
  }
  return ((buffer[offset] & 0xFF) << 24)
       | ((buffer[offset + 1] & 0xFF) << 16)
       | ((buffer[offset + 2] & 0xFF) << 8)
       | (buffer[offset + 3] & 0xFF);
}

/**
 * Decodes UTF-8 bytes to string
 * @param {Uint8Array} buffer - Buffer to decode
 * @param {number} offset - Offset to start
 * @param {number} length - Number of bytes to decode
 * @returns {string} Decoded string
 */
function decodeString(buffer, offset = 0, length = buffer.length - offset) {
  const decoder = new TextDecoder('utf-8');
  const slice = buffer.slice(offset, offset + length);
  return decoder.decode(slice);
}

/**
 * Safely decodes UTF-8 bytes, handling incomplete sequences
 * @param {Uint8Array} buffer - Buffer to decode
 * @returns {string} Decoded string with truncated incomplete UTF-8 sequences removed
 */
function decodeStringSafe(buffer) {
  const decoder = new TextDecoder('utf-8');
  
  // Find the last complete UTF-8 character
  let length = buffer.length;
  for (let i = buffer.length - 1; i >= Math.max(0, buffer.length - 4); i--) {
    const byte = buffer[i];
    // Check if this is the start of a multibyte sequence
    if ((byte & 0xC0) !== 0x80) {
      let sequenceLen = 1;
      if ((byte & 0x80) === 0) sequenceLen = 1;
      else if ((byte & 0xE0) === 0xC0) sequenceLen = 2;
      else if ((byte & 0xF0) === 0xE0) sequenceLen = 3;
      else if ((byte & 0xF8) === 0xF0) sequenceLen = 4;
      
      if (buffer.length - i < sequenceLen) {
        length = i;
      }
      break;
    }
  }
  
  return decoder.decode(buffer.slice(0, length));
}

/**
 * Decodes a MAC address from 6 bytes
 * @param {Uint8Array} buffer - Buffer to decode from
 * @param {number} offset - Offset in buffer
 * @returns {string} MAC address string (AA-BB-CC-DD-EE-FF)
 */
function decodeMACAddress(buffer, offset = 0) {
  if (!buffer || buffer.length < offset + 6) {
    throw new Error('Buffer too small for MAC address');
  }

  const parts = [];
  for (let i = 0; i < 6; i++) {
    const byte = buffer[offset + i];
    parts.push(byte.toString(16).toUpperCase().padStart(2, '0'));
  }
  return parts.join('-');
}

/**
 * Decodes BCD (Binary Coded Decimal) bytes to date/time string
 * @param {Uint8Array} buffer - Buffer to decode from
 * @param {number} offset - Offset in buffer
 * @param {number} length - Number of bytes to decode (typically 5 for MMDDHHMMSS or 7 for YYYYMMDDHHMMSS)
 * @returns {string} Date/time string
 */
function decodeBCD(buffer, offset = 0, length = 5) {
  if (!buffer || buffer.length < offset + length) {
    throw new Error('Buffer too small for BCD decode');
  }

  let result = '';
  for (let i = 0; i < length; i++) {
    const byte = buffer[offset + i];
    const high = (byte >> 4) & 0x0F;
    const low = byte & 0x0F;
    result += high.toString() + low.toString();
  }
  return result;
}

/**
 * Decodes frame header and validates it
 * @param {Uint8Array} buffer - Buffer to decode from
 * @param {number} offset - Offset in buffer
 * @returns {Object} Header info { valid: boolean, offset: number }
 */
function decodeFrameHeader(buffer, offset = 0) {
  if (!buffer || buffer.length < offset + 2) {
    return { valid: false, offset };
  }

  const isValid = buffer[offset] === 0x12 && buffer[offset + 1] === 0x34;
  return {
    valid: isValid,
    offset: offset + 2
  };
}

/**
 * Decodes command ID from frame
 * @param {Uint8Array} buffer - Buffer to decode from
 * @param {number} offset - Offset in buffer (after header)
 * @returns {Object} { commandId: number, offset: number }
 */
function decodeCommandId(buffer, offset = 2) {
  const commandId = decodeU16BE(buffer, offset);
  return {
    commandId,
    offset: offset + 2
  };
}

/**
 * Decodes sequence number from frame
 * @param {Uint8Array} buffer - Buffer to decode from
 * @param {number} offset - Offset in buffer
 * @returns {Object} { sequence: number, offset: number }
 */
function decodeSequence(buffer, offset = 4) {
  const sequence = decodeU32BE(buffer, offset);
  return {
    sequence,
    offset: offset + 4
  };
}

/**
 * Decodes length field from frame
 * @param {Uint8Array} buffer - Buffer to decode from
 * @param {number} offset - Offset in buffer
 * @returns {Object} { length: number, offset: number }
 */
function decodeLength(buffer, offset = 8) {
  const length = decodeU32BE(buffer, offset);
  return {
    length,
    offset: offset + 4
  };
}

/**
 * Parses complete message frame
 * @param {Uint8Array} buffer - Frame buffer to parse
 * @param {number} offset - Offset to start parsing
 * @returns {Object|null} Parsed frame or null if invalid
 */
function parseFrame(buffer, offset = 0) {
  if (!buffer || buffer.length < offset + 12) {
    return null;
  }

  try {
    // Validate header
    const header = decodeFrameHeader(buffer, offset);
    if (!header.valid) {
      return null;
    }

    // Parse command ID
    const cmdInfo = decodeCommandId(buffer, offset + 2);
    
    // Parse sequence
    const seqInfo = decodeSequence(buffer, offset + 4);
    
    // Parse length
    const lenInfo = decodeLength(buffer, offset + 8);
    
    const bodyLength = lenInfo.length;
    const totalFrameLength = 12 + bodyLength;

    // Check if we have the complete frame
    if (buffer.length < offset + totalFrameLength) {
      return null;
    }

    // Extract body
    const body = buffer.slice(offset + 12, offset + 12 + bodyLength);

    return {
      commandId: cmdInfo.commandId,
      sequence: seqInfo.sequence,
      bodyLength: bodyLength,
      body: body,
      frameLength: totalFrameLength,
      offset: offset
    };
  } catch (error) {
    return null;
  }
}

/**
 * Scans buffer for next valid frame header
 * @param {Uint8Array} buffer - Buffer to scan
 * @param {number} offset - Starting offset
 * @returns {number} Offset of next header, or -1 if not found
 */
function findNextFrameHeader(buffer, offset = 0) {
  for (let i = offset; i < buffer.length - 1; i++) {
    if (buffer[i] === 0x12 && buffer[i + 1] === 0x34) {
      return i;
    }
  }
  return -1;
}

/**
 * Decodes variable-length integer (similar to protobuf varint)
 * @param {Uint8Array} buffer - Buffer to decode from
 * @param {number} offset - Offset in buffer
 * @returns {Object} { value: number, bytesRead: number }
 */
function decodeVarint(buffer, offset = 0) {
  let value = 0;
  let shift = 0;
  let bytesRead = 0;

  while (bytesRead < 5 && offset + bytesRead < buffer.length) {
    const byte = buffer[offset + bytesRead];
    bytesRead++;
    value |= (byte & 0x7F) << shift;
    
    if ((byte & 0x80) === 0) {
      break;
    }
    shift += 7;
  }

  return { value, bytesRead };
}

/**
 * Decodes hex string from buffer
 * @param {Uint8Array} buffer - Buffer to decode
 * @param {number} offset - Offset to start
 * @param {number} length - Number of bytes to decode
 * @returns {string} Hex string
 */
function decodeHexString(buffer, offset = 0, length = buffer.length - offset) {
  if (!buffer || buffer.length < offset + length) {
    throw new Error('Buffer too small');
  }

  let hex = '';
  for (let i = 0; i < length; i++) {
    hex += buffer[offset + i].toString(16).padStart(2, '0');
  }
  return hex.toUpperCase();
}

/**
 * Validates frame checksum (if present)
 * @param {Uint8Array} buffer - Frame buffer
 * @param {number} checksumPosition - Position of checksum byte
 * @returns {boolean} True if checksum is valid
 */
function validateChecksum(buffer, checksumPosition) {
  if (!buffer || buffer.length <= checksumPosition) {
    return false;
  }

  let sum = 0;
  for (let i = 0; i < checksumPosition; i++) {
    sum += buffer[i];
  }
  
  const calculatedChecksum = sum & 0xFF;
  const storedChecksum = buffer[checksumPosition];
  
  return calculatedChecksum === storedChecksum;
}

/**
 * Extracts message body as array of numbers
 * @param {Uint8Array} body - Message body
 * @returns {Array<number>} Array of byte values
 */
function decodeBodyAsArray(body) {
  if (!body) {
    return [];
  }

  const result = [];
  for (let i = 0; i < body.length; i++) {
    result.push(body[i] & 0xFF);
  }
  return result;
}

/**
 * Extracts message body as hex string
 * @param {Uint8Array} body - Message body
 * @returns {string} Hex string representation
 */
function decodeBodyAsHex(body) {
  if (!body) {
    return '';
  }

  return decodeHexString(body);
}

/**
 * Extracts message body as UTF-8 string
 * @param {Uint8Array} body - Message body
 * @returns {string} UTF-8 decoded string
 */
function decodeBodyAsString(body) {
  if (!body) {
    return '';
  }

  return decodeStringSafe(body);
}

module.exports = {
  decodeByte,
  decodeU16BE,
  decodeU32BE,
  decodeString,
  decodeStringSafe,
  decodeMACAddress,
  decodeBCD,
  decodeFrameHeader,
  decodeCommandId,
  decodeSequence,
  decodeLength,
  parseFrame,
  findNextFrameHeader,
  decodeVarint,
  decodeHexString,
  validateChecksum,
  decodeBodyAsArray,
  decodeBodyAsHex,
  decodeBodyAsString
};
