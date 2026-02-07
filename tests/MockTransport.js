/**
 * MockTransport — simulates a HiDock device for testing.
 *
 * Implements the same interface as WebUSBTransport:
 *   open(), close(), send(data), receive(), drain(), receiveRaw(), resolvePendingTransfer()
 *
 * When send() is called, it parses the outgoing command and pushes a
 * correctly-formatted binary response into an internal queue.
 * The receive loop in HiNotes then picks it up.
 */

import { ProtocolMessage } from '../src/protocol/ProtocolMessage.js';
import { COMMANDS }        from '../src/constants/commands.js';
import { RESPONSE_CODES }  from '../src/constants/statuses.js';

// ═══════════════════════════════════════════════════
//  Response body builders (raw binary, same format
//  that DeviceHandlers / FileHandlers expect)
// ═══════════════════════════════════════════════════

function writeString(buf, offset, str, fieldLen) {
  for (let i = 0; i < fieldLen; i++) {
    buf[offset + i] = i < str.length ? str.charCodeAt(i) : 0;
  }
}

function write32BE(buf, offset, value) {
  buf[offset]     = (value >>> 24) & 0xFF;
  buf[offset + 1] = (value >>> 16) & 0xFF;
  buf[offset + 2] = (value >>> 8)  & 0xFF;
  buf[offset + 3] = value & 0xFF;
}

function write16BE(buf, offset, value) {
  buf[offset]     = (value >>> 8) & 0xFF;
  buf[offset + 1] = value & 0xFF;
}

/** Build QUERY_DEVICE_INFO body: Status(1)+Model(16)+Serial(16)+FW(4)+HW(2) = 39 B */
function buildDeviceInfoBody(opts = {}) {
  const { model = 'HiDock-P1', serial = 'SN-MOCK-001', fw = [2, 0, 1, 0], hw = 0x0100 } = opts;
  const b = new Uint8Array(39);
  b[0] = RESPONSE_CODES.SUCCESS;
  writeString(b, 1, model, 16);
  writeString(b, 17, serial, 16);
  b[33] = fw[0]; b[34] = fw[1]; b[35] = fw[2]; b[36] = fw[3];
  write16BE(b, 37, hw);
  return b;
}

/** Build GET_DEVICE_STATUS body: Status(1)+Op(1)+Conn(1)+Health(1)+Uptime(4) = 8 B */
function buildDeviceStatusBody() {
  const b = new Uint8Array(8);
  b[0] = RESPONSE_CODES.SUCCESS;
  b[1] = 0x01; // active
  b[2] = 0x01; // usb
  b[3] = 100;  // health
  write32BE(b, 4, 3600); // 1 hour uptime
  return b;
}

/** Build GET_DEVICE_BATTERY body: Status(1)+Level(1)+Health(1)+Charging(1)+Voltage(2) = 6 B */
function buildBatteryBody(level = 85) {
  const b = new Uint8Array(6);
  b[0] = RESPONSE_CODES.SUCCESS;
  b[1] = level;
  b[2] = 100;  // health
  b[3] = 0x00; // discharging
  write16BE(b, 4, 4200); // 4.2V
  return b;
}

/** Build GET_DEVICE_STORAGE body: Status(1)+Total(4)+Used(4) = 9 B */
function buildStorageBody(total = 2 * 1024 * 1024 * 1024, used = 512 * 1024 * 1024) {
  const b = new Uint8Array(9);
  b[0] = RESPONSE_CODES.SUCCESS;
  write32BE(b, 1, total >>> 0);
  write32BE(b, 5, used >>> 0);
  return b;
}

/**
 * Build LIST_FILES body:
 *   Status(1) + EntryCount(2) + entries×[ Name(32) + Size(4) + Type(1) + Timestamp(4) ]
 */
function buildListFilesBody(files) {
  const ENTRY_SIZE = 32 + 4 + 1 + 4; // 41 B per entry
  const b = new Uint8Array(1 + 2 + files.length * ENTRY_SIZE);
  b[0] = RESPONSE_CODES.SUCCESS;
  write16BE(b, 1, files.length);

  let o = 3;
  for (const f of files) {
    writeString(b, o, f.name, 32); o += 32;
    write32BE(b, o, f.size);       o += 4;
    b[o++] = f.isDirectory ? 0x01 : 0x00;
    write32BE(b, o, f.timestamp || Math.floor(Date.now() / 1000)); o += 4;
  }
  return b;
}

/** Build DELETE_FILE body: Status(1) */
function buildDeleteFileBody() {
  return new Uint8Array([RESPONSE_CODES.SUCCESS]);
}

/** Build GET_DEVICE_TIME body: Status(1)+Year(2)+Mon(1)+Day(1)+H(1)+M(1)+S(1) = 8 B */
function buildDeviceTimeBody() {
  const now = new Date();
  const b = new Uint8Array(8);
  b[0] = RESPONSE_CODES.SUCCESS;
  write16BE(b, 1, now.getFullYear());
  b[3] = now.getMonth() + 1;
  b[4] = now.getDate();
  b[5] = now.getHours();
  b[6] = now.getMinutes();
  b[7] = now.getSeconds();
  return b;
}

/** Build SET_DEVICE_TIME body: Status(1) */
function buildSetDeviceTimeBody() {
  return new Uint8Array([RESPONSE_CODES.SUCCESS]);
}

/** Build GET_DEVICE_NAME body: Status(1)+Name(32) = 33 B */
function buildDeviceNameBody(name = 'My HiDock') {
  const b = new Uint8Array(33);
  b[0] = RESPONSE_CODES.SUCCESS;
  writeString(b, 1, name, 32);
  return b;
}

/** Build SET_DEVICE_NAME body: Status(1) */
function buildSetDeviceNameBody() {
  return new Uint8Array([RESPONSE_CODES.SUCCESS]);
}

// ═══════════════════════════════════════════════════
//  MockTransport
// ═══════════════════════════════════════════════════

/** Default virtual file system */
const DEFAULT_FILES = [
  { name: '20260101_120000.hda', size: 1048576, isDirectory: false, timestamp: 1735689600 },
  { name: '20260102_090000.hda', size: 524288,  isDirectory: false, timestamp: 1735776000 },
  { name: 'recordings',          size: 0,        isDirectory: true,  timestamp: 1735600000 },
];

export class MockTransport {
  /**
   * @param {Object} [options]
   * @param {string} [options.productName='Mock HiDock-P1']
   * @param {number} [options.vendorId=14471]
   * @param {number} [options.productId=256]
   * @param {Object[]} [options.files] — virtual file system
   * @param {number} [options.latencyMs=5] — simulated latency
   * @param {number} [options.downloadChunkSize=4096] — bytes per download chunk
   */
  constructor(options = {}) {
    this._productName = options.productName || 'Mock HiDock-P1';
    this._vendorId    = options.vendorId    || 14471;
    this._productId   = options.productId   || 256;
    this._files       = options.files       || [...DEFAULT_FILES];
    this._latencyMs   = options.latencyMs   ?? 5;
    this._chunkSize   = options.downloadChunkSize || 4096;

    this.isOpen = false;

    /** @type {Uint8Array[]} response queue (serialised ProtocolMessage bytes) */
    this._responseQueue = [];

    /** Logs all sent commands for test assertions */
    this.sentCommands = [];

    /** Stats */
    this.stats = { opens: 0, closes: 0, sends: 0, receives: 0, drains: 0 };
  }

  // ─── Transport interface properties ─────────────

  get productName() { return this._productName; }
  get vendorId()    { return this._vendorId; }
  get productId()   { return this._productId; }

  // ─── Lifecycle ──────────────────────────────────

  async open() {
    this.isOpen = true;
    this.stats.opens++;
  }

  async close() {
    this.isOpen = false;
    this.stats.closes++;
  }

  // ─── Send (command from host → mock device) ─────

  async send(data) {
    this.stats.sends++;
    const msg = ProtocolMessage.deserialize(new Uint8Array(data));
    if (!msg) return; // invalid

    this.sentCommands.push({ command: msg.command, sequence: msg.sequence, body: msg.body });

    // Small latency
    if (this._latencyMs > 0) await _delay(this._latencyMs);

    // Generate response and push into queue
    const responseBody = this._generateResponseBody(msg);
    if (responseBody === null) return; // e.g. TRANSFER_FILE handled separately

    const response = new ProtocolMessage(msg.command, msg.sequence, responseBody);
    this._responseQueue.push(response.serialize());
  }

  // ─── Receive (mock device → host) ───────────────

  async receive() {
    this.stats.receives++;

    // Wait (with timeout) for data in queue
    const deadline = Date.now() + 2000;
    while (this._responseQueue.length === 0) {
      if (Date.now() > deadline) return null;
      await _delay(5);
    }

    return this._responseQueue.shift();
  }

  receiveRaw() {
    return this.receive().then(data => {
      if (!data) return { data: null };
      return { data: { buffer: data.buffer, byteLength: data.length } };
    });
  }

  async drain(_timeout = 100) {
    this.stats.drains++;
    return { pendingTransfer: null, drained: 0 };
  }

  async resolvePendingTransfer(_transferPromise) {
    return null;
  }

  // ─── Response generation ────────────────────────

  /** @private */
  _generateResponseBody(request) {
    switch (request.command) {
      case COMMANDS.QUERY_DEVICE_INFO:
        return buildDeviceInfoBody();
      case COMMANDS.GET_DEVICE_STATUS:
        return buildDeviceStatusBody();
      case COMMANDS.GET_DEVICE_BATTERY:
        return buildBatteryBody();
      case COMMANDS.GET_DEVICE_STORAGE:
        return buildStorageBody();
      case COMMANDS.LIST_FILES:
        return buildListFilesBody(this._files);
      case COMMANDS.DELETE_FILE:
        return buildDeleteFileBody();
      case COMMANDS.GET_DEVICE_TIME:
        return buildDeviceTimeBody();
      case COMMANDS.SET_DEVICE_TIME:
        return buildSetDeviceTimeBody();
      case COMMANDS.GET_DEVICE_NAME:
        return buildDeviceNameBody();
      case COMMANDS.SET_DEVICE_NAME:
        return buildSetDeviceNameBody();
      case COMMANDS.TRANSFER_FILE: {
        // File download — push raw data chunks into queue
        this._handleTransferFile(request);
        return null; // responses pushed directly
      }
      case COMMANDS.GET_FILE_BLOCK: {
        // Block-by-block download — return requested block
        this._handleGetFileBlock(request);
        return null; // response pushed directly
      }
      default:
        // Generic success
        return new Uint8Array([RESPONSE_CODES.SUCCESS]);
    }
  }

  /**
   * Simulate file download: push file data as protocol-wrapped chunks.
   * @private
   */
  _handleTransferFile(request) {
    // Parse filename from request body
    const bodyStr = new TextDecoder().decode(request.body);
    const filename = bodyStr.replace(/\0+$/, '');

    const file = this._files.find(f => f.name === filename);
    if (!file) {
      // File not found — push error response
      const errBody = new Uint8Array([RESPONSE_CODES.FILE_NOT_FOUND]);
      const errMsg = new ProtocolMessage(request.command, request.sequence, errBody);
      this._responseQueue.push(errMsg.serialize());
      return;
    }

    // For TRANSFER_FILE, just push an ACK to indicate transfer initiated
    // The actual data will be requested via GET_FILE_BLOCK
    const ackBody = new Uint8Array([RESPONSE_CODES.SUCCESS]);
    const ackMsg = new ProtocolMessage(0x8000, request.sequence, ackBody);
    this._responseQueue.push(ackMsg.serialize());
  }

  /**
   * Handle GET_FILE_BLOCK request: return the requested block of data.
   * Request body format: [filename\0][offset:4B BE][size:4B BE]
   * @private
   */
  _handleGetFileBlock(request) {
    const body = request.body;

    // Parse filename (null-terminated string)
    let filenameEnd = 0;
    while (filenameEnd < body.length && body[filenameEnd] !== 0) filenameEnd++;
    const filename = new TextDecoder().decode(body.slice(0, filenameEnd));

    // Parse offset and size (4 bytes each, big-endian)
    const offsetStart = filenameEnd + 1;
    const offset = (body[offsetStart] << 24) | (body[offsetStart + 1] << 16) |
                   (body[offsetStart + 2] << 8) | body[offsetStart + 3];
    const sizeStart = offsetStart + 4;
    const requestedSize = (body[sizeStart] << 24) | (body[sizeStart + 1] << 16) |
                          (body[sizeStart + 2] << 8) | body[sizeStart + 3];

    const file = this._files.find(f => f.name === filename);
    if (!file) {
      const errBody = new Uint8Array([RESPONSE_CODES.FILE_NOT_FOUND]);
      const errMsg = new ProtocolMessage(request.command, request.sequence, errBody);
      this._responseQueue.push(errMsg.serialize());
      return;
    }

    // Calculate actual bytes to return
    const remaining = file.size - offset;
    const actualSize = Math.min(requestedSize, remaining, this._chunkSize);

    if (actualSize <= 0) {
      // End of file
      const eofBody = new Uint8Array([RESPONSE_CODES.SUCCESS]);
      const eofMsg = new ProtocolMessage(0x8000, request.sequence, eofBody);
      this._responseQueue.push(eofMsg.serialize());
      return;
    }

    // Generate block data with deterministic pattern: (offset + i) mod 256
    const blockBody = new Uint8Array(actualSize);
    for (let i = 0; i < actualSize; i++) {
      blockBody[i] = (offset + i) & 0xFF;
    }

    // Wrap in protocol message
    const pm = new ProtocolMessage(request.command, request.sequence, blockBody);
    this._responseQueue.push(pm.serialize());
  }

  // ─── Test helpers ───────────────────────────────

  /** Add a file to the virtual file system. */
  addFile(name, size, isDirectory = false) {
    this._files.push({ name, size, isDirectory, timestamp: Math.floor(Date.now() / 1000) });
  }

  /** Remove a file from the virtual file system. */
  removeFile(name) {
    this._files = this._files.filter(f => f.name !== name);
  }

  /** Inject a raw response into the queue (for edge-case testing). */
  injectResponse(data) {
    this._responseQueue.push(data instanceof Uint8Array ? data : new Uint8Array(data));
  }

  /** Get the last sent command. */
  getLastSentCommand() {
    return this.sentCommands[this.sentCommands.length - 1] || null;
  }

  /** Reset all state. */
  reset() {
    this.sentCommands = [];
    this._responseQueue = [];
    this.stats = { opens: 0, closes: 0, sends: 0, receives: 0, drains: 0 };
  }
}

function _delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
