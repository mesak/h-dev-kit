/**
 * MessageBuffer — manages buffering and frame extraction from incoming data.
 *
 * Handles partial messages and frame alignment.
 * Also provides a static `decodeAllWithRemainder()` method for one-shot
 * chunk processing (used during file downloads).
 *
 * Based on Jensen protocol/message.js MessageBuffer, converted to ES modules.
 * Enhanced with isPartialPacket detection from our download-fix work.
 *
 * @module protocol/MessageBuffer
 */

import { PROTOCOL } from '../constants/protocol.js';
import { ProtocolMessage } from './ProtocolMessage.js';

export class MessageBuffer {
  /**
   * @param {number} [initialSize=102400] — initial buffer capacity (bytes)
   */
  constructor(initialSize = 100 * 1024) {
    /** @type {Uint8Array} */
    this.buffer = new Uint8Array(initialSize);
    /** @type {number} */
    this.length = 0;
  }

  // ─── Instance Methods ─────────────────────────────

  /**
   * Append data to the internal buffer.
   * @param {Uint8Array|number[]} data
   */
  append(data) {
    if (!data || data.length === 0) return;

    const needed = this.length + data.length;
    if (needed > this.buffer.length) {
      const newBuf = new Uint8Array(Math.max(this.buffer.length * 2, needed));
      newBuf.set(this.buffer.subarray(0, this.length));
      this.buffer = newBuf;
    }
    for (let i = 0; i < data.length; i++) {
      this.buffer[this.length + i] = data[i];
    }
    this.length += data.length;
  }

  /**
   * Try to extract the next complete message from the internal buffer.
   * @returns {{ message: ProtocolMessage, bytesConsumed: number }|null}
   */
  extractMessage() {
    if (this.length < PROTOCOL.HEADER_LENGTH) return null;

    // Scan for header
    let start = -1;
    for (let i = 0; i <= this.length - 2; i++) {
      if (this.buffer[i] === PROTOCOL.HEADER_BYTE_1 &&
          this.buffer[i + 1] === PROTOCOL.HEADER_BYTE_2) {
        start = i;
        break;
      }
    }
    if (start === -1) {
      if (this.length > 1024) this.length = 0; // clear junk
      return null;
    }

    // Skip data before header
    if (start > 0) {
      this.buffer.copyWithin(0, start, this.length);
      this.length -= start;
    }

    if (this.length < PROTOCOL.HEADER_LENGTH) return null;

    // Parse body length
    const bodyLen =
      ((this.buffer[8] & 0xFF) << 24) |
      ((this.buffer[9] & 0xFF) << 16) |
      ((this.buffer[10] & 0xFF) << 8) |
      (this.buffer[11] & 0xFF);

    const totalLen = PROTOCOL.HEADER_LENGTH + bodyLen;
    if (this.length < totalLen) return null; // incomplete

    try {
      const slice = this.buffer.subarray(0, totalLen);
      const message = ProtocolMessage.deserialize(slice);
      if (message) {
        return { message, bytesConsumed: totalLen };
      }
    } catch {
      // Invalid – skip one byte
      this.buffer.copyWithin(0, 1, this.length);
      this.length--;
    }
    return null;
  }

  /** Remove `count` bytes from the front of the buffer. */
  consume(count) {
    if (count >= this.length) {
      this.length = 0;
    } else {
      this.buffer.copyWithin(0, count, this.length);
      this.length -= count;
    }
  }

  /** Clear the buffer completely. */
  clear() {
    this.length = 0;
  }

  getLength() {
    return this.length;
  }

  // ─── Static Helpers (used in download loop) ───────

  /**
   * Decode all complete protocol packets from a raw data chunk.
   *
   * Unlike the instance method, this does NOT skip invalid bytes — it stops
   * at the first non-protocol boundary so callers can handle remaining data
   * (partial packets or raw file data) appropriately.
   *
   * @param {Uint8Array} buffer
   * @returns {{ messages: ProtocolMessage[], remaining: Uint8Array, isPartialPacket: boolean }}
   */
  static decodeAllWithRemainder(buffer) {
    const messages = [];
    let offset = 0;
    let isPartialPacket = false;

    while (offset < buffer.length) {
      // Not enough for a full header
      if (buffer.length - offset < PROTOCOL.HEADER_LENGTH) {
        if (buffer.length - offset >= 1 && buffer[offset] === PROTOCOL.HEADER_BYTE_1) {
          if (buffer.length - offset === 1 || buffer[offset + 1] === PROTOCOL.HEADER_BYTE_2) {
            isPartialPacket = true;
          }
        }
        break;
      }

      // Not a protocol header → stop
      if (buffer[offset] !== PROTOCOL.HEADER_BYTE_1 ||
          buffer[offset + 1] !== PROTOCOL.HEADER_BYTE_2) {
        break;
      }

      // Full header available but not a valid packet (false-positive 0x1234)
      if (!ProtocolMessage.isValidPacketHeader(buffer, offset)) {
        break;
      }

      // Try to decode
      try {
        const msg = ProtocolMessage.deserialize(buffer.subarray(offset));
        if (!msg) {
          // Valid header but body incomplete
          isPartialPacket = true;
          break;
        }
        messages.push(msg);
        offset += msg.getSize();
      } catch {
        break;
      }
    }

    const remaining = offset < buffer.length
      ? buffer.slice(offset)
      : new Uint8Array(0);

    return { messages, remaining, isPartialPacket };
  }

  /**
   * Decode all complete packets (skip invalid bytes — resilient mode).
   * Useful for command response parsing, NOT for download data.
   *
   * @param {Uint8Array} buffer
   * @returns {ProtocolMessage[]}
   */
  static decodeAll(buffer) {
    const messages = [];
    let offset = 0;

    while (offset < buffer.length) {
      if (buffer.length - offset < PROTOCOL.HEADER_LENGTH) break;

      if (buffer[offset] !== PROTOCOL.HEADER_BYTE_1 ||
          buffer[offset + 1] !== PROTOCOL.HEADER_BYTE_2) {
        offset++;
        continue;
      }

      try {
        const msg = ProtocolMessage.deserialize(buffer.subarray(offset));
        if (!msg) break;
        messages.push(msg);
        offset += msg.getSize();
      } catch {
        offset++;
      }
    }

    return messages;
  }
}
