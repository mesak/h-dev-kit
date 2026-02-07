/**
 * @file message.js
 * @description Core message framing and protocol handling for Jensen device communication
 * Handles message parsing, validation, and transmission with proper header/footer management
 */

const HEADER_START = 0x12;
const HEADER_END = 0x34;
const PROTOCOL_VERSION = 1;

/**
 * ProtocolMessage - Represents a single message in the Jensen communication protocol
 * 
 * Message format:
 * [Header(0x1234)][Command(2B)][Sequence(4B)][Length(4B)][Body(N bytes)][Checksum(N bytes)]
 * 
 * @class
 */
class ProtocolMessage {
  /**
   * Create a new protocol message
   * @param {number} command - The command ID to send
   * @param {number} sequence - Unique sequence number for this message
   * @param {Uint8Array|Array} body - Message body/payload data
   */
  constructor(command, sequence, body = []) {
    this.command = command;
    this.sequence = sequence;
    this.body = body instanceof Uint8Array ? body : new Uint8Array(body || []);
    this.timestamp = Date.now();
    this.retries = 0;
    this.maxRetries = 3;
  }

  /**
   * Get total message size in bytes
   * @returns {number} Total message length
   */
  getSize() {
    return 12 + this.body.length; // header(2) + cmd(2) + seq(4) + len(4) + body
  }

  /**
   * Check if message has expired
   * @param {number} timeoutMs - Timeout in milliseconds
   * @returns {boolean} True if message has expired
   */
  isExpired(timeoutMs = 5000) {
    return Date.now() - this.timestamp > timeoutMs;
  }

  /**
   * Check if message can be retried
   * @returns {boolean} True if retries remaining
   */
  canRetry() {
    return this.retries < this.maxRetries;
  }

  /**
   * Increment retry counter
   */
  incrementRetry() {
    this.retries++;
  }

  /**
   * Serialize message to binary format
   * @returns {Uint8Array} Binary message data
   */
  serialize() {
    const size = this.getSize();
    const buffer = new Uint8Array(size);
    let offset = 0;

    // Header: 0x1234
    buffer[offset++] = HEADER_START;  // 0x12
    buffer[offset++] = HEADER_END;    // 0x34

    // Command (2 bytes, big-endian)
    buffer[offset++] = (this.command >> 8) & 0xFF;
    buffer[offset++] = this.command & 0xFF;

    // Sequence (4 bytes, big-endian)
    buffer[offset++] = (this.sequence >> 24) & 0xFF;
    buffer[offset++] = (this.sequence >> 16) & 0xFF;
    buffer[offset++] = (this.sequence >> 8) & 0xFF;
    buffer[offset++] = this.sequence & 0xFF;

    // Body length (4 bytes, big-endian)
    const bodyLen = this.body.length;
    buffer[offset++] = (bodyLen >> 24) & 0xFF;
    buffer[offset++] = (bodyLen >> 16) & 0xFF;
    buffer[offset++] = (bodyLen >> 8) & 0xFF;
    buffer[offset++] = bodyLen & 0xFF;

    // Body data
    if (this.body && this.body.length > 0) {
      for (let i = 0; i < this.body.length; i++) {
        buffer[offset++] = this.body[i];
      }
    }

    return buffer;
  }

  /**
   * Create a ProtocolMessage from raw binary data
   * @param {Uint8Array} buffer - Binary buffer containing message
   * @returns {ProtocolMessage|null} Parsed message or null if invalid
   */
  static deserialize(buffer) {
    if (!buffer || buffer.length < 12) {
      return null;
    }

    // Validate header
    if (buffer[0] !== HEADER_START || buffer[1] !== HEADER_END) {
      throw new Error('Invalid message header');
    }

    let offset = 2;

    // Parse command (2 bytes)
    const command = ((buffer[offset] & 0xFF) << 8) | (buffer[offset + 1] & 0xFF);
    offset += 2;

    // Parse sequence (4 bytes)
    const sequence = ((buffer[offset] & 0xFF) << 24)
                   | ((buffer[offset + 1] & 0xFF) << 16)
                   | ((buffer[offset + 2] & 0xFF) << 8)
                   | (buffer[offset + 3] & 0xFF);
    offset += 4;

    // Parse body length (4 bytes)
    const bodyLen = ((buffer[offset] & 0xFF) << 24)
                  | ((buffer[offset + 1] & 0xFF) << 16)
                  | ((buffer[offset + 2] & 0xFF) << 8)
                  | (buffer[offset + 3] & 0xFF);
    offset += 4;

    // Validate sufficient data for body
    if (buffer.length < offset + bodyLen) {
      return null;
    }

    // Extract body
    const body = buffer.slice(offset, offset + bodyLen);

    return new ProtocolMessage(command, sequence, body);
  }

  /**
   * Convert message to readable string for logging
   * @returns {string} String representation
   */
  toString() {
    return `ProtocolMessage(cmd=0x${this.command.toString(16).padStart(4, '0')}, seq=${this.sequence}, bodyLen=${this.body.length})`;
  }
}

/**
 * MessageBuffer - Manages buffering and parsing of incoming message data
 * Handles partial messages and frame alignment
 * 
 * @class
 */
class MessageBuffer {
  constructor() {
    this.buffer = new Uint8Array(1024 * 100); // 100KB buffer
    this.length = 0;
  }

  /**
   * Append data to buffer
   * @param {Uint8Array|Array} data - Data to append
   */
  append(data) {
    if (!data || data.length === 0) return;

    const needed = this.length + data.length;
    if (needed > this.buffer.length) {
      // Expand buffer if needed
      const newBuffer = new Uint8Array(Math.max(this.buffer.length * 2, needed));
      newBuffer.set(this.buffer.subarray(0, this.length));
      this.buffer = newBuffer;
    }

    for (let i = 0; i < data.length; i++) {
      this.buffer[this.length + i] = data[i];
    }
    this.length += data.length;
  }

  /**
   * Try to extract next complete message from buffer
   * @returns {Object|null} Object with message and bytesConsumed, or null if incomplete
   */
  extractMessage() {
    if (this.length < 12) {
      return null;
    }

    // Scan for header
    let startIdx = -1;
    for (let i = 0; i < this.length - 1; i++) {
      if (this.buffer[i] === HEADER_START && this.buffer[i + 1] === HEADER_END) {
        startIdx = i;
        break;
      }
    }

    if (startIdx === -1) {
      // No header found - clear buffer if it's large
      if (this.length > 1024) {
        this.length = 0;
      }
      return null;
    }

    // Skip data before header
    if (startIdx > 0) {
      this.buffer.copyWithin(0, startIdx, this.length);
      this.length -= startIdx;
    }

    if (this.length < 12) {
      return null;
    }

    // Parse length field
    const bodyLen = ((this.buffer[8] & 0xFF) << 24)
                  | ((this.buffer[9] & 0xFF) << 16)
                  | ((this.buffer[10] & 0xFF) << 8)
                  | (this.buffer[11] & 0xFF);

    const totalLen = 12 + bodyLen;

    if (this.length < totalLen) {
      return null; // Incomplete message
    }

    try {
      const messageBuffer = this.buffer.subarray(0, totalLen);
      const message = ProtocolMessage.deserialize(messageBuffer);

      if (message) {
        return {
          message,
          bytesConsumed: totalLen
        };
      }
    } catch (error) {
      // Invalid message, skip this byte and try next
      this.buffer.copyWithin(0, 1, this.length);
      this.length--;
      return null;
    }

    return null;
  }

  /**
   * Consume bytes from buffer
   * @param {number} count - Number of bytes to consume
   */
  consume(count) {
    if (count >= this.length) {
      this.length = 0;
    } else {
      this.buffer.copyWithin(0, count, this.length);
      this.length -= count;
    }
  }

  /**
   * Clear the buffer
   */
  clear() {
    this.length = 0;
  }

  /**
   * Get current buffer utilization
   * @returns {number} Number of bytes in buffer
   */
  getLength() {
    return this.length;
  }

  /**
   * Get available space in buffer
   * @returns {number} Available bytes
   */
  getAvailable() {
    return this.buffer.length - this.length;
  }
}

/**
 * MessageQueue - Manages outgoing message queue
 * 
 * @class
 */
class MessageQueue {
  constructor(maxSize = 100) {
    this.messages = [];
    this.maxSize = maxSize;
  }

  /**
   * Enqueue a message
   * @param {ProtocolMessage} message - Message to enqueue
   * @returns {boolean} True if enqueued successfully
   */
  enqueue(message) {
    if (this.messages.length >= this.maxSize) {
      return false;
    }
    this.messages.push(message);
    return true;
  }

  /**
   * Dequeue next message
   * @returns {ProtocolMessage|null} Next message or null if queue empty
   */
  dequeue() {
    return this.messages.length > 0 ? this.messages.shift() : null;
  }

  /**
   * Peek at next message without removing
   * @returns {ProtocolMessage|null} Next message or null if queue empty
   */
  peek() {
    return this.messages.length > 0 ? this.messages[0] : null;
  }

  /**
   * Get queue size
   * @returns {number} Number of messages in queue
   */
  size() {
    return this.messages.length;
  }

  /**
   * Clear all messages
   */
  clear() {
    this.messages = [];
  }

  /**
   * Check if queue is empty
   * @returns {boolean} True if empty
   */
  isEmpty() {
    return this.messages.length === 0;
  }

  /**
   * Check if queue is full
   * @returns {boolean} True if full
   */
  isFull() {
    return this.messages.length >= this.maxSize;
  }
}

module.exports = {
  ProtocolMessage,
  MessageBuffer,
  MessageQueue,
  HEADER_START,
  HEADER_END,
  PROTOCOL_VERSION
};
