/**
 * @file fileHandlers.js
 * @description Handlers for file transfer, listing, and management operations
 * 
 * This module manages command handlers for:
 * - File listing and directory operations
 * - File transfer (upload/download)
 * - File deletion and information queries
 * - Directory creation and deletion
 */

const { COMMANDS } = require('../constants/commands');
const { RESPONSE_CODES } = require('../constants/statuses');

/**
 * File Handlers - Manages file operation command handling
 * @class
 */
class FileHandlers {
  /**
   * Create a new FileHandlers instance
   * @param {Object} options - Handler configuration
   * @param {Function} options.sendCommand - Function to send command to device
   * @param {Function} options.onError - Error callback
   */
  constructor(options = {}) {
    this.sendCommand = options.sendCommand || null;
    this.onError = options.onError || (() => {});
    this.handlers = {};
    this.fileTransfers = new Map(); // Track ongoing transfers
    this.registerHandlers();
  }

  /**
   * Register all file-specific command handlers
   * @private
   */
  registerHandlers() {
    this.handlers[COMMANDS.LIST_FILES] = this.handleListFiles.bind(this);
    this.handlers[COMMANDS.GET_FILE_INFO] = this.handleGetFileInfo.bind(this);
    this.handlers[COMMANDS.DELETE_FILE] = this.handleDeleteFile.bind(this);
    this.handlers[COMMANDS.UPLOAD_FILE] = this.handleUploadFile.bind(this);
    this.handlers[COMMANDS.DOWNLOAD_FILE] = this.handleDownloadFile.bind(this);
    this.handlers[COMMANDS.CREATE_DIRECTORY] = this.handleCreateDirectory.bind(this);
    this.handlers[COMMANDS.DELETE_DIRECTORY] = this.handleDeleteDirectory.bind(this);
    this.handlers[COMMANDS.TRANSFER_FILE] = this.handleTransferFile.bind(this);
  }

  /**
   * Get the handler for a specific command
   * @param {number} commandId - The command ID
   * @returns {Function|null} The handler function, or null if not found
   */
  getHandler(commandId) {
    return this.handlers[commandId] || null;
  }

  /**
   * Check if a handler is registered for a command
   * @param {number} commandId - The command ID
   * @returns {boolean} True if handler exists
   */
  hasHandler(commandId) {
    return commandId in this.handlers;
  }

  /**
   * Handle LIST_FILES command response
   * Retrieves directory listing with file metadata
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Parsed file listing
   */
  handleListFiles(message) {
    if (!message || !message.body) {
      throw new Error('Invalid file list response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][EntryCount(2B)][(Name(32B)][Size(4B)][Type(1B)][Timestamp(4B))...]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`File list query failed with status: 0x${status.toString(16)}`);
      return { status, error: true, files: [] };
    }

    const entryCount = (body[offset] << 8) | body[offset + 1];
    offset += 2;

    const files = [];

    for (let i = 0; i < entryCount; i++) {
      // File name (null-terminated, 32 bytes)
      const filename = this.readString(body, offset, 32);
      offset += 32;

      // File size (4 bytes, big-endian)
      const size = this.read32BE(body, offset);
      offset += 4;

      // File type (1 byte: 0x00=file, 0x01=directory)
      const type = body[offset++];
      const isDirectory = type === 0x01;

      // Modification timestamp (4 bytes, Unix timestamp)
      const timestamp = this.read32BE(body, offset);
      offset += 4;

      files.push({
        name: filename,
        size: size,
        type: isDirectory ? 'directory' : 'file',
        isDirectory: isDirectory,
        modifiedTime: new Date(timestamp * 1000),
        modifiedTimestamp: timestamp,
        sizeMB: (size / 1024 / 1024).toFixed(2),
      });
    }

    return {
      status,
      count: entryCount,
      files: files,
      timestamp: Date.now(),
    };
  }

  /**
   * Handle GET_FILE_INFO command response
   * Retrieves detailed information about a specific file
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Parsed file information
   */
  handleGetFileInfo(message) {
    if (!message || !message.body) {
      throw new Error('Invalid file info response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][Name(32B)][Size(4B)][Type(1B)][Timestamp(4B)][CRC32(4B)]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`File info query failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    const filename = this.readString(body, offset, 32);
    offset += 32;

    const size = this.read32BE(body, offset);
    offset += 4;

    const type = body[offset++];
    const isDirectory = type === 0x01;

    const timestamp = this.read32BE(body, offset);
    offset += 4;

    const crc32 = this.read32BE(body, offset);

    return {
      status,
      name: filename,
      size: size,
      type: isDirectory ? 'directory' : 'file',
      isDirectory: isDirectory,
      modifiedTime: new Date(timestamp * 1000),
      modifiedTimestamp: timestamp,
      crc32: `0x${crc32.toString(16).padStart(8, '0')}`,
      sizeMB: (size / 1024 / 1024).toFixed(2),
      timestamp: Date.now(),
    };
  }

  /**
   * Handle DELETE_FILE command response
   * Confirms file was deleted successfully
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Deletion result
   */
  handleDeleteFile(message) {
    if (!message || !message.body) {
      throw new Error('Invalid delete file response: missing message body');
    }

    const body = message.body;
    const status = body[0];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Delete file failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    return {
      status,
      success: true,
      message: 'File deleted successfully',
      timestamp: Date.now(),
    };
  }

  /**
   * Handle UPLOAD_FILE command response
   * Handles file upload progress and completion
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Upload status
   */
  handleUploadFile(message) {
    if (!message || !message.body) {
      throw new Error('Invalid upload file response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][TransferId(4B)][BytesReceived(4B)][Speed(2B)]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS && status !== RESPONSE_CODES.IN_PROGRESS) {
      this.onError(`Upload failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    const transferId = this.read32BE(body, offset);
    offset += 4;

    const bytesReceived = this.read32BE(body, offset);
    offset += 4;

    const speed = (body[offset] << 8) | body[offset + 1]; // KB/s

    return {
      status,
      transferId,
      bytesReceived,
      speed: speed, // KB/s
      inProgress: status === RESPONSE_CODES.IN_PROGRESS,
      complete: status === RESPONSE_CODES.SUCCESS,
      timestamp: Date.now(),
    };
  }

  /**
   * Handle DOWNLOAD_FILE command response
   * Handles file download progress and completion
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Download status
   */
  handleDownloadFile(message) {
    if (!message || !message.body) {
      throw new Error('Invalid download file response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][TransferId(4B)][BytesSent(4B)][Speed(2B)][FileSize(4B)]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS && status !== RESPONSE_CODES.IN_PROGRESS) {
      this.onError(`Download failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    const transferId = this.read32BE(body, offset);
    offset += 4;

    const bytesSent = this.read32BE(body, offset);
    offset += 4;

    const speed = (body[offset] << 8) | body[offset + 1]; // KB/s
    offset += 2;

    const fileSize = this.read32BE(body, offset);

    const progress = fileSize > 0 ? Math.round((bytesSent / fileSize) * 100) : 0;

    return {
      status,
      transferId,
      bytesSent,
      fileSize,
      speed: speed, // KB/s
      progress: progress, // percentage
      inProgress: status === RESPONSE_CODES.IN_PROGRESS,
      complete: status === RESPONSE_CODES.SUCCESS,
      timestamp: Date.now(),
    };
  }

  /**
   * Handle CREATE_DIRECTORY command response
   * Confirms directory creation was successful
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Creation result
   */
  handleCreateDirectory(message) {
    if (!message || !message.body) {
      throw new Error('Invalid create directory response: missing message body');
    }

    const body = message.body;
    const status = body[0];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Create directory failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    return {
      status,
      success: true,
      message: 'Directory created successfully',
      timestamp: Date.now(),
    };
  }

  /**
   * Handle DELETE_DIRECTORY command response
   * Confirms directory deletion was successful
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Deletion result
   */
  handleDeleteDirectory(message) {
    if (!message || !message.body) {
      throw new Error('Invalid delete directory response: missing message body');
    }

    const body = message.body;
    const status = body[0];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Delete directory failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    return {
      status,
      success: true,
      message: 'Directory deleted successfully',
      timestamp: Date.now(),
    };
  }

  /**
   * Handle TRANSFER_FILE command response
   * Generic file transfer handler supporting bidirectional transfers
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Transfer status
   */
  handleTransferFile(message) {
    if (!message || !message.body) {
      throw new Error('Invalid transfer file response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][TransferId(4B)][Direction(1B)][Progress(1B)][Speed(2B)]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS && status !== RESPONSE_CODES.IN_PROGRESS) {
      this.onError(`Transfer failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    const transferId = this.read32BE(body, offset);
    offset += 4;

    const direction = body[offset++]; // 0x00=upload, 0x01=download
    const progress = body[offset++]; // 0-100
    const speed = (body[offset] << 8) | body[offset + 1]; // KB/s

    const directionMap = {
      0x00: 'upload',
      0x01: 'download',
    };

    return {
      status,
      transferId,
      direction: directionMap[direction] || 'unknown',
      progress: progress,
      speed: speed, // KB/s
      inProgress: status === RESPONSE_CODES.IN_PROGRESS,
      complete: status === RESPONSE_CODES.SUCCESS,
      timestamp: Date.now(),
    };
  }

  /**
   * Read a null-terminated string from buffer
   * @private
   * @param {Uint8Array} buffer - Data buffer
   * @param {number} offset - Starting offset
   * @param {number} maxLength - Maximum string length
   * @returns {string} Parsed string
   */
  readString(buffer, offset, maxLength) {
    let str = '';
    for (let i = 0; i < maxLength && offset + i < buffer.length; i++) {
      const byte = buffer[offset + i];
      if (byte === 0) break;
      str += String.fromCharCode(byte);
    }
    return str;
  }

  /**
   * Read 32-bit big-endian value from buffer
   * @private
   * @param {Uint8Array} buffer - Data buffer
   * @param {number} offset - Starting offset
   * @returns {number} 32-bit value
   */
  read32BE(buffer, offset) {
    return (buffer[offset] << 24) | (buffer[offset + 1] << 16) | 
           (buffer[offset + 2] << 8) | buffer[offset + 3];
  }
}

module.exports = FileHandlers;
