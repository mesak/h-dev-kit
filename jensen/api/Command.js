/**
 * @file Command.js
 * @description Command builder for constructing Jensen device commands
 * 
 * Provides a fluent API for building complex commands with proper validation
 * and encoding, making it easy to construct device commands with consistent
 * structure and error handling.
 */

const { COMMANDS, getCommandName, getCommandCategory } = require('../constants/commands');
const { encodeString, encodeU16BE, encodeU32BE, encodeByte, encodeMACAddress, encodeBCD } = require('../protocol/encoder');
const { ProtocolMessage } = require('../protocol/message');

/**
 * Command - Fluent builder for constructing device commands
 * @class
 */
class Command {
  /**
   * Create a new Command builder instance
   * @param {number|string} commandId - Command ID (numeric or name string)
   * @param {Object} [options] - Command options
   * @param {number} [options.sequence] - Message sequence number (auto-assigned if not provided)
   * @param {Function} [options.validateData] - Custom data validation function
   */
  constructor(commandId, options = {}) {
    // Support both numeric IDs and command name strings
    if (typeof commandId === 'string') {
      if (!(commandId in COMMANDS)) {
        throw new Error(`Unknown command name: ${commandId}`);
      }
      this.commandId = COMMANDS[commandId];
      this.commandName = commandId;
    } else {
      this.commandId = commandId;
      this.commandName = getCommandName(commandId) || `UNKNOWN_0x${commandId.toString(16)}`;
    }

    this.sequence = options.sequence || this.generateSequence();
    this.body = [];
    this.validateData = options.validateData || null;
    this.metadata = {};
    this.errors = [];
  }

  /**
   * Generate a unique sequence number
   * @private
   * @returns {number} Sequence number
   */
  generateSequence() {
    if (!Command.sequenceCounter) {
      Command.sequenceCounter = 0;
    }
    return ++Command.sequenceCounter;
  }

  /**
   * Add byte data to command body
   * @param {number} value - Byte value (0-255)
   * @returns {Command} This instance for chaining
   */
  addByte(value) {
    if (typeof value !== 'number' || value < 0 || value > 255) {
      this.errors.push(`Invalid byte value: ${value}`);
    } else {
      this.body.push(encodeByte(value));
    }
    return this;
  }

  /**
   * Add 16-bit value (big-endian)
   * @param {number} value - 16-bit value
   * @returns {Command} This instance for chaining
   */
  addU16(value) {
    if (typeof value !== 'number' || value < 0 || value > 0xFFFF) {
      this.errors.push(`Invalid U16 value: ${value}`);
    } else {
      this.body.push(...encodeU16BE(value));
    }
    return this;
  }

  /**
   * Add 32-bit value (big-endian)
   * @param {number} value - 32-bit value
   * @returns {Command} This instance for chaining
   */
  addU32(value) {
    if (typeof value !== 'number' || value < 0 || value > 0xFFFFFFFF) {
      this.errors.push(`Invalid U32 value: ${value}`);
    } else {
      this.body.push(...encodeU32BE(value));
    }
    return this;
  }

  /**
   * Add string data to command body
   * @param {string} str - String to add
   * @param {Object} [options] - String options
   * @param {number} [options.maxLength] - Maximum string length
   * @param {boolean} [options.nullTerminate=true] - Add null terminator
   * @returns {Command} This instance for chaining
   */
  addString(str, options = {}) {
    if (typeof str !== 'string') {
      this.errors.push(`Invalid string value: ${str}`);
      return this;
    }

    const { maxLength, nullTerminate = true } = options;

    if (maxLength && str.length > maxLength) {
      this.errors.push(`String exceeds max length: ${str.length} > ${maxLength}`);
      return this;
    }

    const encoded = encodeString(str);
    this.body.push(...encoded);

    if (nullTerminate) {
      this.body.push(0x00);
    }

    return this;
  }

  /**
   * Add MAC address bytes to command body
   * @param {string} mac - MAC address (format: XX:XX:XX:XX:XX:XX)
   * @returns {Command} This instance for chaining
   */
  addMAC(mac) {
    try {
      const encoded = encodeMACAddress(mac);
      this.body.push(...encoded);
    } catch (err) {
      this.errors.push(`Invalid MAC address: ${mac} - ${err.message}`);
    }
    return this;
  }

  /**
   * Add BCD-encoded date/time to command body
   * @param {Date|string} dateTime - Date object or ISO string
   * @returns {Command} This instance for chaining
   */
  addDateTime(dateTime) {
    try {
      const encoded = encodeBCD(dateTime);
      this.body.push(...encoded);
    } catch (err) {
      this.errors.push(`Invalid date/time: ${dateTime} - ${err.message}`);
    }
    return this;
  }

  /**
   * Add binary data directly to command body
   * @param {Uint8Array|Array|Buffer} data - Binary data
   * @returns {Command} This instance for chaining
   */
  addBinary(data) {
    if (!Array.isArray(data) && !(data instanceof Uint8Array) && !Buffer.isBuffer(data)) {
      this.errors.push(`Invalid binary data type: ${typeof data}`);
      return this;
    }
    this.body.push(...data);
    return this;
  }

  /**
   * Add padding bytes (zeros) to command body
   * @param {number} count - Number of zero bytes to add
   * @returns {Command} This instance for chaining
   */
  addPadding(count) {
    if (typeof count !== 'number' || count < 0) {
      this.errors.push(`Invalid padding count: ${count}`);
      return this;
    }
    this.body.push(...new Array(count).fill(0));
    return this;
  }

  /**
   * Set custom metadata for the command
   * @param {Object} metadata - Metadata key-value pairs
   * @returns {Command} This instance for chaining
   */
  setMetadata(metadata) {
    this.metadata = { ...this.metadata, ...metadata };
    return this;
  }

  /**
   * Validate the command structure
   * @returns {boolean} True if valid
   */
  validate() {
    if (this.errors.length > 0) {
      return false;
    }

    if (this.validateData && typeof this.validateData === 'function') {
      try {
        return this.validateData(this);
      } catch (err) {
        this.errors.push(`Custom validation failed: ${err.message}`);
        return false;
      }
    }

    return true;
  }

  /**
   * Get validation errors
   * @returns {Array<string>} List of validation errors
   */
  getErrors() {
    return [...this.errors];
  }

  /**
   * Build and return the ProtocolMessage
   * @returns {ProtocolMessage} Constructed protocol message
   * @throws {Error} If command validation fails
   */
  build() {
    if (!this.validate()) {
      throw new Error(`Command validation failed: ${this.errors.join('; ')}`);
    }

    const message = new ProtocolMessage(this.commandId, this.sequence, new Uint8Array(this.body));
    message.metadata = { ...this.metadata, commandName: this.commandName };
    return message;
  }

  /**
   * Get command information
   * @returns {Object} Command details
   */
  getInfo() {
    return {
      commandId: this.commandId,
      commandName: this.commandName,
      category: getCommandCategory(this.commandId),
      sequence: this.sequence,
      bodySize: this.body.length,
      totalSize: this.body.length + 12, // header(2) + cmd(2) + seq(4) + len(4)
      isValid: this.validate(),
      errors: this.getErrors(),
    };
  }

  /**
   * Reset the command builder
   * @returns {Command} This instance for chaining
   */
  reset() {
    this.body = [];
    this.errors = [];
    this.metadata = {};
    this.sequence = this.generateSequence();
    return this;
  }

  /**
   * Clone the command builder
   * @returns {Command} New Command instance with same configuration
   */
  clone() {
    const cloned = new Command(this.commandId, { sequence: this.sequence });
    cloned.body = [...this.body];
    cloned.errors = [...this.errors];
    cloned.metadata = { ...this.metadata };
    cloned.validateData = this.validateData;
    return cloned;
  }
}

module.exports = {
  Command,
};
