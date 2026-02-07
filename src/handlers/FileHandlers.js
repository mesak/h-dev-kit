/**
 * FileHandlers — response handlers for file listing, transfer, and management.
 *
 * Based on Jensen handlers/fileHandlers.js, converted to ES modules.
 *
 * @module handlers/FileHandlers
 */

import { COMMANDS } from '../constants/commands.js';
import { RESPONSE_CODES } from '../constants/statuses.js';
import { readNullTerminatedString, decodeU32BE, decodeU16BE } from '../protocol/decoder.js';
import { FileListParser } from '../parsers/FileListParser.js';

export class FileHandlers {
  /**
   * @param {Object} [options]
   * @param {Function} [options.onError]
   */
  constructor(options = {}) {
    this.onError = options.onError || (() => {});
    /** @type {Object<number, Function>} */
    this.handlers = {};
    /** Track ongoing transfers */
    this.fileTransfers = new Map();
    this._register();
  }

  /** @private */
  _register() {
    // HiDock P1 real IDs
    this.handlers[COMMANDS.GET_FILE_LIST]     = this.handleListFiles.bind(this);
    this.handlers[COMMANDS.TRANSFER_FILE]     = this.handleTransferFile.bind(this);

    // Extended Jensen IDs (may differ from HiDock P1)
    this.handlers[COMMANDS.GET_FILE_INFO]     = this.handleGetFileInfo.bind(this);
    this.handlers[COMMANDS.DELETE_FILE]        = this.handleDeleteFile.bind(this);
    this.handlers[COMMANDS.UPLOAD_FILE]       = this.handleUploadFile.bind(this);
    this.handlers[COMMANDS.DOWNLOAD_FILE]     = this.handleDownloadFile.bind(this);
    this.handlers[COMMANDS.CREATE_DIRECTORY]  = this.handleCreateDirectory.bind(this);
    this.handlers[COMMANDS.DELETE_DIRECTORY]  = this.handleDeleteDirectory.bind(this);
  }

  getHandler(commandId) { return this.handlers[commandId] || null; }
  hasHandler(commandId) { return commandId in this.handlers; }

  // ─── Handlers ───────────────────────────────────

  /**
   * LIST_FILES (0x11)
   *
   * Supports two response formats:
   *  1. HiDock native — body contains 0x05-marker entries parsed by FileListParser
   *  2. Jensen generic — [Status(1B)][EntryCount(2B)][(Name(32B)][Size(4B)][Type(1B)][Timestamp(4B))...]
   *
   * We attempt HiDock-native first because real devices use that format.
   */
  handleListFiles(message) {
    const body = this._validateBody(message, 'file list');

    // ── 1. Try HiDock native format (0x05 entry markers) ──────────
    const nativeFiles = FileListParser.parse(body);
    if (nativeFiles.length > 0) {
      return {
        status: RESPONSE_CODES.SUCCESS,
        count: nativeFiles.length,
        files: nativeFiles,
        timestamp: Date.now(),
      };
    }

    // ── 2. Fallback: Jensen generic format ────────────────────────
    let o = 0;
    const status = body[o++];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`File list failed with status: 0x${status.toString(16)}`);
      return { status, error: `status 0x${status.toString(16)}`, files: [] };
    }

    const entryCount = (body[o] << 8) | body[o + 1]; o += 2;
    const files = [];

    for (let i = 0; i < entryCount; i++) {
      const name = readNullTerminatedString(body, o, 32); o += 32;
      const size = this._read32BE(body, o); o += 4;
      const type = body[o++];
      const isDirectory = type === 0x01;
      const timestamp = this._read32BE(body, o); o += 4;

      files.push({
        name,
        size,
        type: isDirectory ? 'directory' : 'file',
        isDirectory,
        modifiedTime: new Date(timestamp * 1000),
        modifiedTimestamp: timestamp,
        sizeMB: (size / 1024 / 1024).toFixed(2),
      });
    }

    return { status, count: entryCount, files, timestamp: Date.now() };
  }

  /**
   * GET_FILE_INFO (0x13)
   * Response: [Status(1B)][Name(32B)][Size(4B)][Type(1B)][Timestamp(4B)][CRC32(4B)]
   */
  handleGetFileInfo(message) {
    const body = this._validateBody(message, 'file info');
    let o = 0;
    const status = body[o++];
    if (status !== RESPONSE_CODES.SUCCESS) return this._error(status, 'file info');

    const name = readNullTerminatedString(body, o, 32); o += 32;
    const size = this._read32BE(body, o); o += 4;
    const type = body[o++];
    const isDirectory = type === 0x01;
    const timestamp = this._read32BE(body, o); o += 4;
    const crc32 = this._read32BE(body, o);

    return {
      status, name, size,
      type: isDirectory ? 'directory' : 'file',
      isDirectory,
      modifiedTime: new Date(timestamp * 1000),
      crc32: `0x${crc32.toString(16).padStart(8, '0')}`,
      sizeMB: (size / 1024 / 1024).toFixed(2),
      timestamp: Date.now(),
    };
  }

  /** DELETE_FILE (0x12) */
  handleDeleteFile(message) {
    const body = this._validateBody(message, 'delete file');
    const status = body[0];
    if (status !== RESPONSE_CODES.SUCCESS) return this._error(status, 'delete file');
    return { status, success: true, timestamp: Date.now() };
  }

  /**
   * UPLOAD_FILE (0x14)
   * Response: [Status(1B)][TransferId(4B)][BytesReceived(4B)][Speed(2B)]
   */
  handleUploadFile(message) {
    const body = this._validateBody(message, 'upload');
    let o = 0;
    const status = body[o++];
    if (status !== RESPONSE_CODES.SUCCESS && status !== RESPONSE_CODES.IN_PROGRESS) {
      return this._error(status, 'upload');
    }

    const transferId    = this._read32BE(body, o); o += 4;
    const bytesReceived = this._read32BE(body, o); o += 4;
    const speed         = (body[o] << 8) | body[o + 1];

    return {
      status, transferId, bytesReceived, speed,
      inProgress: status === RESPONSE_CODES.IN_PROGRESS,
      complete:   status === RESPONSE_CODES.SUCCESS,
      timestamp:  Date.now(),
    };
  }

  /**
   * DOWNLOAD_FILE (0x15)
   * Response: [Status(1B)][TransferId(4B)][BytesSent(4B)][Speed(2B)][FileSize(4B)]
   */
  handleDownloadFile(message) {
    const body = this._validateBody(message, 'download');
    let o = 0;
    const status = body[o++];
    if (status !== RESPONSE_CODES.SUCCESS && status !== RESPONSE_CODES.IN_PROGRESS) {
      return this._error(status, 'download');
    }

    const transferId = this._read32BE(body, o); o += 4;
    const bytesSent  = this._read32BE(body, o); o += 4;
    const speed      = (body[o] << 8) | body[o + 1]; o += 2;
    const fileSize   = this._read32BE(body, o);
    const progress   = fileSize > 0 ? Math.round((bytesSent / fileSize) * 100) : 0;

    return {
      status, transferId, bytesSent, fileSize, speed, progress,
      inProgress: status === RESPONSE_CODES.IN_PROGRESS,
      complete:   status === RESPONSE_CODES.SUCCESS,
      timestamp:  Date.now(),
    };
  }

  /**
   * TRANSFER_FILE (0x10)
   * Response: [Status(1B)][TransferId(4B)][Direction(1B)][Progress(1B)][Speed(2B)]
   */
  handleTransferFile(message) {
    const body = this._validateBody(message, 'transfer');
    let o = 0;
    const status = body[o++];
    if (status !== RESPONSE_CODES.SUCCESS && status !== RESPONSE_CODES.IN_PROGRESS) {
      return this._error(status, 'transfer');
    }

    const transferId = this._read32BE(body, o); o += 4;
    const direction  = body[o++];
    const progress   = body[o++];
    const speed      = (body[o] << 8) | body[o + 1];

    return {
      status, transferId,
      direction: direction === 0x00 ? 'upload' : 'download',
      progress, speed,
      inProgress: status === RESPONSE_CODES.IN_PROGRESS,
      complete:   status === RESPONSE_CODES.SUCCESS,
      timestamp:  Date.now(),
    };
  }

  /** CREATE_DIRECTORY (0x16) */
  handleCreateDirectory(message) {
    const body = this._validateBody(message, 'create directory');
    const status = body[0];
    if (status !== RESPONSE_CODES.SUCCESS) return this._error(status, 'create directory');
    return { status, success: true, timestamp: Date.now() };
  }

  /** DELETE_DIRECTORY (0x17) */
  handleDeleteDirectory(message) {
    const body = this._validateBody(message, 'delete directory');
    const status = body[0];
    if (status !== RESPONSE_CODES.SUCCESS) return this._error(status, 'delete directory');
    return { status, success: true, timestamp: Date.now() };
  }

  // ─── Helpers ────────────────────────────────────

  /** @private */
  _validateBody(message, label) {
    if (!message || !message.body) throw new Error(`Invalid ${label} response: missing body`);
    return message.body;
  }

  /** @private */
  _error(status, label) {
    const msg = `${label} failed with status: 0x${status.toString(16)}`;
    this.onError(msg);
    return { status, error: msg };
  }

  /** @private */
  _read32BE(buf, o) {
    return ((buf[o] << 24) | (buf[o+1] << 16) | (buf[o+2] << 8) | buf[o+3]) >>> 0;
  }
}
