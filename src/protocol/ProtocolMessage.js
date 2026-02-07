/**
 * ProtocolMessage — represents a single message in the Jensen communication protocol.
 *
 * Frame format:
 *   [Header 0x1234 (2 B)][Command (2 B)][Sequence (4 B)][Length (4 B)][Body (N B)]
 *
 * Based on Jensen protocol/message.js, converted to ES modules.
 *
 * @module protocol/ProtocolMessage
 */

import { PROTOCOL } from '../constants/protocol.js';

/** Maximum reasonable body length — anything larger is considered invalid. */
const MAX_BODY_LENGTH = 2 * 1024 * 1024; // 2 MB

export class ProtocolMessage {
  /**
   * @param {number} command  - Command ID
   * @param {number} sequence - Unique sequence number
   * @param {Uint8Array|number[]} [body=[]] - Payload data
   */
  constructor(command, sequence, body = []) {
    /** @type {number} */
    this.command = command;
    /** @type {number} */
    this.sequence = sequence;
    /** @type {Uint8Array} */
    this.body = body instanceof Uint8Array ? body : new Uint8Array(body || []);
    /** @type {number} */
    this.timestamp = Date.now();
    /** @type {number} */
    this.retries = 0;
    /** @type {number} */
    this.maxRetries = 3;
    /** @type {Object} */
    this.metadata = {};
  }

  /** Total message size in bytes (header + body). */
  getSize() {
    return PROTOCOL.HEADER_LENGTH + this.body.length;
  }

  /** Check if message has expired. */
  isExpired(timeoutMs = 5000) {
    return Date.now() - this.timestamp > timeoutMs;
  }

  canRetry() {
    return this.retries < this.maxRetries;
  }

  incrementRetry() {
    this.retries++;
  }

  // ─── Serialization ──────────────────────────────

  /**
   * Serialize to binary for USB transmission.
   * @returns {Uint8Array}
   */
  serialize() {
    const size = this.getSize();
    const buf = new Uint8Array(size);
    let o = 0;

    // Header
    buf[o++] = PROTOCOL.HEADER_BYTE_1; // 0x12
    buf[o++] = PROTOCOL.HEADER_BYTE_2; // 0x34

    // Command (2 B big-endian)
    buf[o++] = (this.command >> 8) & 0xFF;
    buf[o++] = this.command & 0xFF;

    // Sequence (4 B big-endian)
    buf[o++] = (this.sequence >> 24) & 0xFF;
    buf[o++] = (this.sequence >> 16) & 0xFF;
    buf[o++] = (this.sequence >> 8) & 0xFF;
    buf[o++] = this.sequence & 0xFF;

    // Body length (4 B big-endian)
    const bLen = this.body.length;
    buf[o++] = (bLen >> 24) & 0xFF;
    buf[o++] = (bLen >> 16) & 0xFF;
    buf[o++] = (bLen >> 8) & 0xFF;
    buf[o++] = bLen & 0xFF;

    // Body
    if (bLen > 0) buf.set(this.body, o);

    return buf;
  }

  /**
   * Deserialize a ProtocolMessage from raw binary data.
   * @param {Uint8Array} buffer
   * @returns {ProtocolMessage|null}
   */
  static deserialize(buffer) {
    if (!buffer || buffer.length < PROTOCOL.HEADER_LENGTH) return null;

    if (buffer[0] !== PROTOCOL.HEADER_BYTE_1 || buffer[1] !== PROTOCOL.HEADER_BYTE_2) {
      throw new Error('Invalid message header');
    }

    let o = 2;
    const command = ((buffer[o] & 0xFF) << 8) | (buffer[o + 1] & 0xFF);
    o += 2;

    const sequence =
      ((buffer[o] & 0xFF) << 24) |
      ((buffer[o + 1] & 0xFF) << 16) |
      ((buffer[o + 2] & 0xFF) << 8) |
      (buffer[o + 3] & 0xFF);
    o += 4;

    const bodyLen =
      ((buffer[o] & 0xFF) << 24) |
      ((buffer[o + 1] & 0xFF) << 16) |
      ((buffer[o + 2] & 0xFF) << 8) |
      (buffer[o + 3] & 0xFF);
    o += 4;

    if (buffer.length < o + bodyLen) return null; // incomplete

    const body = buffer.slice(o, o + bodyLen);
    return new ProtocolMessage(command, sequence, body);
  }

  // ─── Static Validation ──────────────────────────

  /**
   * Validate whether a buffer at a given offset contains a plausible
   * protocol packet header (beyond just the 0x12 0x34 signature).
   *
   * Checks command-ID range and payload length reasonableness.
   *
   * @param {Uint8Array} buffer
   * @param {number} [offset=0]
   * @returns {boolean}
   */
  static isValidPacketHeader(buffer, offset = 0) {
    if (buffer.length - offset < PROTOCOL.HEADER_LENGTH) return false;

    if (buffer[offset] !== PROTOCOL.HEADER_BYTE_1 ||
        buffer[offset + 1] !== PROTOCOL.HEADER_BYTE_2) return false;

    // Command ID: 0x01-0xFF (host) or 0x8000-0x80FF (response)
    const cmdId = (buffer[offset + 2] << 8) | buffer[offset + 3];
    const isHostCmd = cmdId >= 0x01 && cmdId <= 0xFF;
    const isResponse = cmdId >= 0x8000 && cmdId <= 0x80FF;
    if (!isHostCmd && !isResponse) return false;

    // Payload length
    const bodyLen = (
      (buffer[offset + 8] << 24) |
      (buffer[offset + 9] << 16) |
      (buffer[offset + 10] << 8) |
      buffer[offset + 11]
    ) >>> 0;
    if ((bodyLen & 0xFFFFFF) > MAX_BODY_LENGTH) return false;

    return true;
  }

  // ─── Helpers ────────────────────────────────────

  /** Get body as UTF-8 string. */
  getBodyAsString() {
    return new TextDecoder('utf-8').decode(this.body);
  }

  /** Hex dump of body for debugging. */
  getBodyHex(maxBytes = 64) {
    const slice = this.body.slice(0, Math.min(maxBytes, this.body.length));
    return Array.from(slice).map(b => b.toString(16).padStart(2, '0')).join(' ');
  }

  toString() {
    return `ProtocolMessage(cmd=0x${this.command.toString(16).padStart(4, '0')}, seq=${this.sequence}, bodyLen=${this.body.length})`;
  }
}
