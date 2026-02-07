/**
 * Command — fluent builder for constructing device commands.
 *
 * Based on Jensen api/Command.js, converted to ES modules.
 * Removed Node.js Buffer references for browser compatibility.
 *
 * @module api/Command
 */

import { COMMANDS, getCommandName, getCommandCategory } from '../constants/commands.js';
import { encodeString, encodeU16BE, encodeU32BE, encodeByte, encodeMACAddress } from '../protocol/encoder.js';
import { ProtocolMessage } from '../protocol/ProtocolMessage.js';

/** Auto-incrementing sequence counter (shared across all Command instances). */
let _sequenceCounter = 0;

export class Command {
  /**
   * @param {number|string} commandId — numeric ID or key name from COMMANDS
   * @param {Object} [options]
   * @param {number} [options.sequence] — override auto-generated sequence
   */
  constructor(commandId, options = {}) {
    if (typeof commandId === 'string') {
      if (!(commandId in COMMANDS)) throw new Error(`Unknown command name: ${commandId}`);
      this.commandId = COMMANDS[commandId];
      this.commandName = commandId;
    } else {
      this.commandId = commandId;
      this.commandName = getCommandName(commandId);
    }

    this.sequence = options.sequence ?? ++_sequenceCounter;
    /** @type {number[]} */
    this.body = [];
    /** @type {Object} */
    this.metadata = {};
    /** @type {string[]} */
    this.errors = [];
  }

  // ─── Fluent body builders ───────────────────────

  /** Add a single byte (0-255). */
  addByte(value) {
    if (typeof value !== 'number' || value < 0 || value > 255) {
      this.errors.push(`Invalid byte: ${value}`);
    } else {
      this.body.push(encodeByte(value));
    }
    return this;
  }

  /** Add 16-bit big-endian value. */
  addU16(value) {
    if (typeof value !== 'number' || value < 0 || value > 0xFFFF) {
      this.errors.push(`Invalid U16: ${value}`);
    } else {
      this.body.push(...encodeU16BE(value));
    }
    return this;
  }

  /** Add 32-bit big-endian value. */
  addU32(value) {
    if (typeof value !== 'number' || value < 0 || value > 0xFFFFFFFF) {
      this.errors.push(`Invalid U32: ${value}`);
    } else {
      this.body.push(...encodeU32BE(value));
    }
    return this;
  }

  /**
   * Add a UTF-8 string.
   * @param {string} str
   * @param {Object} [opts]
   * @param {number} [opts.maxLength]
   * @param {boolean} [opts.nullTerminate=true]
   */
  addString(str, opts = {}) {
    if (typeof str !== 'string') { this.errors.push(`Invalid string: ${str}`); return this; }
    const { maxLength, nullTerminate = true } = opts;
    if (maxLength && str.length > maxLength) { this.errors.push(`String too long: ${str.length}>${maxLength}`); return this; }

    const encoded = encodeString(str);
    this.body.push(...encoded);
    if (nullTerminate) this.body.push(0x00);
    return this;
  }

  /** Add raw binary data (Uint8Array or number[]). */
  addBinary(data) {
    if (!Array.isArray(data) && !(data instanceof Uint8Array)) {
      this.errors.push(`Invalid binary data type: ${typeof data}`);
      return this;
    }
    this.body.push(...data);
    return this;
  }

  /** Add a MAC address ("AA-BB-CC-DD-EE-FF"). */
  addMAC(mac) {
    try {
      this.body.push(...encodeMACAddress(mac));
    } catch (err) {
      this.errors.push(`Invalid MAC: ${mac} - ${err.message}`);
    }
    return this;
  }

  /** Add padding (zero) bytes. */
  addPadding(count) {
    if (typeof count !== 'number' || count < 0) { this.errors.push(`Invalid padding: ${count}`); return this; }
    this.body.push(...new Array(count).fill(0));
    return this;
  }

  /** Set custom metadata. */
  setMetadata(meta) {
    this.metadata = { ...this.metadata, ...meta };
    return this;
  }

  // ─── Build & Validate ───────────────────────────

  /** Validate the command. */
  validate() {
    return this.errors.length === 0;
  }

  /** Get validation errors. */
  getErrors() {
    return [...this.errors];
  }

  /**
   * Build a ProtocolMessage from this command.
   * @returns {ProtocolMessage}
   */
  build() {
    if (!this.validate()) {
      throw new Error(`Command validation failed: ${this.errors.join('; ')}`);
    }
    const msg = new ProtocolMessage(this.commandId, this.sequence, new Uint8Array(this.body));
    msg.metadata = { ...this.metadata, commandName: this.commandName };
    return msg;
  }

  /** Get command info summary. */
  getInfo() {
    return {
      commandId: this.commandId,
      commandName: this.commandName,
      category: getCommandCategory(this.commandId),
      sequence: this.sequence,
      bodySize: this.body.length,
      totalSize: this.body.length + 12,
      isValid: this.validate(),
      errors: this.getErrors(),
    };
  }

  /** Reset builder for reuse. */
  reset() {
    this.body = [];
    this.errors = [];
    this.metadata = {};
    this.sequence = ++_sequenceCounter;
    return this;
  }

  /** Clone this command builder. */
  clone() {
    const c = new Command(this.commandId, { sequence: this.sequence });
    c.body = [...this.body];
    c.errors = [...this.errors];
    c.metadata = { ...this.metadata };
    return c;
  }
}
