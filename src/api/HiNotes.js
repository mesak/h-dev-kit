/**
 * HiNotes — main API for HiDock device operations.
 *
 * Architecture based on Jensen api/Jensen.js.
 * Combines protocol layer, handler registry, transport, and command builder
 * into a cohesive high-level API.
 *
 * @module api/HiNotes
 */

import { Logger, LOG_LEVELS } from './Logger.js';
import { Command } from './Command.js';
import { COMMANDS, getCommandName } from '../constants/commands.js';
import { HandlerRegistry } from '../handlers/index.js';
import { ProtocolMessage } from '../protocol/ProtocolMessage.js';
import { MessageBuffer } from '../protocol/MessageBuffer.js';
import { FileListParser } from '../parsers/FileListParser.js';
import { concatBuffers } from '../protocol/encoder.js';

export class HiNotes {
  /**
   * @param {Object} [options]
   * @param {string}  [options.name='HiNotes Device']
   * @param {import('../transport/WebUSBTransport.js').WebUSBTransport} [options.transport]
   * @param {Function} [options.onEvent]
   * @param {Function} [options.onError]
   * @param {number}   [options.requestTimeout=5000]
   * @param {boolean}  [options.autoRetry=true]
   * @param {number}   [options.maxRetries=3]
   * @param {string}   [options.logLevel='INFO']
   */
  constructor(options = {}) {
    this.name = options.name || 'HiNotes Device';
    /** @type {import('../transport/WebUSBTransport.js').WebUSBTransport} */
    this.transport = options.transport || null;
    this.onEvent = options.onEvent || (() => {});
    this.onError = options.onError || (() => {});
    this.requestTimeout = options.requestTimeout || 5000;
    this.autoRetry = options.autoRetry !== false;
    this.maxRetries = options.maxRetries || 3;

    // Logging
    const logLevel = LOG_LEVELS[options.logLevel] || LOG_LEVELS.INFO;
    this.logger = new Logger({ name: this.name, level: logLevel });

    // Handler registry
    this.handlers = new HandlerRegistry({
      sendCommand: this.sendCommand.bind(this),
      onError: (err) => { this.logger.error('Handler error', { error: err }); this.onError(err); },
      onEvent: (evt) => { this.logger.debug('Event', { event: evt }); this.onEvent(evt); },
    });

    // State
    this.isConnected = false;
    this.deviceInfo = null;
    /** @type {Map<number, { resolve: Function, reject: Function }>} */
    this.pendingRequests = new Map();
    this.requestSequence = 0;

    // Message buffer for receive-loop frame extraction
    this._messageBuffer = new MessageBuffer();
    this._receiveLoopActive = false;
    this._receiveLoopPromise = null;

    this.logger.info('HiNotes API initialized');
  }

  // ════════════════════════════════════════════════
  //  Connection
  // ════════════════════════════════════════════════

  /**
   * Connect to the device.
   * Opens transport and starts the background receive loop.
   */
  async connect() {
    if (!this.transport) throw new Error('No transport configured');
    this.logger.info('Connecting to device...');

    await this.transport.open();
    this.isConnected = true;
    this._startReceiveLoop();

    this.logger.info('Connected successfully');
    return true;
  }

  /**
   * Disconnect from the device.
   */
  async disconnect() {
    if (!this.isConnected) return true;
    this.logger.info('Disconnecting...');

    this._stopReceiveLoop();

    // Reject all pending requests
    for (const [seq, { reject }] of this.pendingRequests) {
      reject(new Error('Disconnected'));
    }
    this.pendingRequests.clear();

    await this.transport.close();
    this.isConnected = false;
    this.logger.info('Disconnected');
    return true;
  }

  // ════════════════════════════════════════════════
  //  Send / Receive
  // ════════════════════════════════════════════════

  /**
   * Send a command and optionally wait for the response.
   *
   * @param {Command|ProtocolMessage} command
   * @param {Object} [options]
   * @param {boolean} [options.expectResponse=true]
   * @param {number}  [options.timeout]
   * @returns {Promise<Object>}
   */
  async sendCommand(command, options = {}) {
    if (!this.isConnected) throw new Error('Not connected');

    const message = command instanceof Command ? command.build() : command;
    if (!message || !message.serialize) throw new Error('Invalid command format');

    const { expectResponse = true, timeout = this.requestTimeout } = options;
    const sequence = message.sequence;

    this.logger.debug('Sending command', {
      command: message.metadata?.commandName || getCommandName(message.command),
      sequence,
      bodySize: message.body.length,
    });

    const serialized = message.serialize();
    await this.transport.send(serialized);

    if (!expectResponse) return { success: true, sequence };

    return await this._waitForResponse(sequence, timeout);
  }

  /**
   * Wait for a response matched by sequence number.
   * The background receive loop calls handleMessage() which resolves this.
   *
   * @private
   * @param {number} sequence
   * @param {number} timeout
   * @returns {Promise<Object>}
   */
  _waitForResponse(sequence, timeout) {
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        this.pendingRequests.delete(sequence);
        reject(new Error(`Command timeout after ${timeout}ms`));
      }, timeout);

      this.pendingRequests.set(sequence, {
        resolve: (data) => { clearTimeout(timeoutId); this.pendingRequests.delete(sequence); resolve(data); },
        reject:  (err)  => { clearTimeout(timeoutId); this.pendingRequests.delete(sequence); reject(err); },
      });
    });
  }

  /**
   * Handle an incoming device message.
   * Routes to handler, then resolves any pending request for the same sequence.
   *
   * @param {ProtocolMessage} message
   */
  handleMessage(message) {
    try {
      const cmdName = getCommandName(message.command);
      this.logger.debug('Received', {
        command: cmdName,
        sequence: message.sequence,
        bodySize: message.body.length,
        bodyHex: Array.from(message.body.slice(0, 32)).map(b => b.toString(16).padStart(2, '0')).join(' '),
      });

      // Route to handler
      const response = this.handlers.hasHandler(message.command)
        ? this.handlers.handleResponse(message.command, message)
        : { command: message.command, body: message.body, raw: true };

      // Always attach raw body so callers can do alternative parsing
      response._rawBody = message.body;
      response._rawCommand = message.command;

      // Resolve pending request
      if (this.pendingRequests.has(message.sequence)) {
        this.pendingRequests.get(message.sequence).resolve(response);
      }
    } catch (err) {
      this.logger.error('Message handling failed', { error: err.message });
    }
  }

  // ════════════════════════════════════════════════
  //  Background Receive Loop
  // ════════════════════════════════════════════════

  /** @private */
  _startReceiveLoop() {
    this._receiveLoopActive = true;
    this._receiveLoopPromise = this._receiveLoop();
  }

  /** @private */
  _stopReceiveLoop() {
    this._receiveLoopActive = false;
  }

  /** @private */
  async _receiveLoop() {
    while (this._receiveLoopActive && this.isConnected) {
      try {
        const data = await this.transport.receive();
        if (!data || data.length === 0) continue;

        this._messageBuffer.append(data);

        let result;
        while ((result = this._messageBuffer.extractMessage())) {
          this._messageBuffer.consume(result.bytesConsumed);
          this.handleMessage(result.message);
        }
      } catch (err) {
        if (!this._receiveLoopActive) break;
        this.logger.error('Receive loop error', { error: err.message });
        // Small delay before retrying
        await new Promise(r => setTimeout(r, 100));
      }
    }
  }

  // ════════════════════════════════════════════════
  //  High-Level Device Operations
  // ════════════════════════════════════════════════

  /**
   * Query device information.
   * @returns {Promise<Object>}
   */
  async getDeviceInfo() {
    const cmd = new Command(COMMANDS.QUERY_DEVICE_INFO);
    const response = await this.sendCommand(cmd);

    // If handler parsed it, use it (even with some undefined fields)
    if (!response.error) {
      this.deviceInfo = response;
      this.logger.info('Device info retrieved', { model: response.model, serial: response.serial });
      return response;
    }

    // Handler failed — try to read the raw body as a plain text string
    if (response._rawBody && response._rawBody.length > 0) {
      const raw = response._rawBody;
      const text = new TextDecoder().decode(raw).replace(/\0+/g, ' ').trim();
      this.logger.info('Device info (raw text fallback)', { text, bodyLen: raw.length });
      const info = {
        model: text || 'Unknown',
        serial: '',
        firmwareVersion: '',
        hardwareRevision: 0,
        rawText: text,
        timestamp: Date.now(),
      };
      this.deviceInfo = info;
      return info;
    }

    throw new Error(`Device info failed: ${response.error}`);
  }

  /**
   * Get device status.
   * @returns {Promise<Object>}
   */
  async getDeviceStatus() {
    return this.sendCommand(new Command(COMMANDS.GET_DEVICE_STATUS));
  }

  /**
   * Get battery level.
   * @returns {Promise<number>} percentage 0-100
   */
  async getBatteryLevel() {
    const response = await this.sendCommand(new Command(COMMANDS.GET_DEVICE_BATTERY));
    if (response.error) throw new Error('Battery query failed');
    return response.percentage;
  }

  /**
   * Get storage info.
   * @returns {Promise<Object>}
   */
  async getStorageInfo() {
    return this.sendCommand(new Command(COMMANDS.GET_DEVICE_STORAGE));
  }

  // ════════════════════════════════════════════════
  //  File Operations
  // ════════════════════════════════════════════════

  /**
   * List files on device.
   * @param {string} [path='/']
   * @returns {Promise<Object[]>} file entries
   */
  async listFiles(path = '/') {
    // HiDock P1: command 0x04, NO body
    const cmd = new Command(COMMANDS.GET_FILE_LIST);
    // Do NOT add a path string — real device doesn't expect one.

    const response = await this.sendCommand(cmd);

    // Strategy 1: try FileListParser on raw body (HiDock native 0x05-marker format)
    if (response._rawBody && response._rawBody.length > 0) {
      const nativeFiles = FileListParser.parse(response._rawBody);
      if (nativeFiles.length > 0) {
        this.logger.info('Files listed (native parser)', { path, count: nativeFiles.length });
        return nativeFiles;
      }
    }

    // Strategy 2: handler already parsed files successfully
    if (!response.error && response.files && response.files.length > 0) {
      this.logger.info('Files listed (handler)', { path, count: response.files.length });
      return response.files;
    }

    // Strategy 3: handler returned files but 0 entries (valid empty dir)
    if (!response.error && response.files) {
      this.logger.info('Files listed (empty)', { path });
      return response.files;
    }

    // All strategies failed — log hex dump for debugging
    const bodyHex = response._rawBody
      ? Array.from(response._rawBody.slice(0, 64)).map(b => b.toString(16).padStart(2, '0')).join(' ')
      : '(no body)';
    this.logger.error('List files: all parsing strategies failed', { error: response.error, bodyHex });
    throw new Error(`List files failed (body[0:64]: ${bodyHex})`);
  }

  /**
   * Delete a file from the device.
   * @param {string} filePath
   * @returns {Promise<Object>}
   */
  async deleteFile(filePath) {
    const cmd = new Command(COMMANDS.DELETE_FILE);
    cmd.addString(filePath);

    const response = await this.sendCommand(cmd);
    if (response.error) throw new Error(`Delete failed: ${response.error}`);
    this.logger.info('File deleted', { path: filePath });
    return response;
  }

  // ════════════════════════════════════════════════
  //  File Download
  // ════════════════════════════════════════════════

  /**
   * Default block size for chunked downloads (4KB).
   * @private
   */
  static BLOCK_SIZE = 4096;

  /**
   * Download a file from the device using block-by-block requests.
   *
   * Based on Jensen protocol analysis: after TRANSFER_FILE initiates the
   * download session, we may need to request each block via GET_FILE_BLOCK.
   *
   * @param {string}  filename
   * @param {number}  fileSize — expected file size in bytes
   * @param {Object}  [options]
   * @param {Function} [options.onProgress] — (received, total) => void
   * @param {AbortSignal} [options.signal]
   * @param {number}  [options.blockSize=4096] — block size for chunked requests
   * @param {boolean} [options.useBlockRequests=true] — use GET_FILE_BLOCK for each chunk
   * @returns {Promise<Uint8Array>} file data
   */
  async downloadFile(filename, fileSize, options = {}) {
    if (!this.isConnected) throw new Error('Not connected');

    const {
      onProgress,
      signal,
      blockSize = HiNotes.BLOCK_SIZE,
      useBlockRequests = true,
    } = options;

    this.logger.info(`Downloading: ${filename} (${fileSize} bytes, blockSize=${blockSize})`);

    // ── 1. Pause receive loop ─────────────────────
    this._stopReceiveLoop();

    try {
      // ── 2. Drain stale USB buffer ─────────────────
      const { pendingTransfer: drainedPending } = await this.transport.drain();

      // ── 3. Send TRANSFER_FILE command to initiate ──
      const initCmd = new Command(COMMANDS.TRANSFER_FILE);
      initCmd.addString(filename);
      const initMsg = initCmd.build();
      await this.transport.send(initMsg.serialize());
      this.logger.debug('TRANSFER_FILE sent', { sequence: initMsg.sequence });

      // Read initial response
      let firstTransferPending = drainedPending;
      let initialRaw;
      if (firstTransferPending) {
        initialRaw = await this.transport.resolvePendingTransfer(firstTransferPending);
        firstTransferPending = null;
      } else {
        initialRaw = await this.transport.receive();
      }

      // Check for error response
      if (initialRaw && initialRaw.length >= 12) {
        const { messages } = MessageBuffer.decodeAllWithRemainder(initialRaw);
        for (const pm of messages) {
          if (pm.command >= 0x8001 && pm.command <= 0x80FF) {
            throw new Error(`Device error: ${pm.getBodyAsString() || 'Transfer rejected'}`);
          }
        }
      }

      // ── 4. Download data ────────────────────────────
      const chunks = [];
      let received = 0;
      let transferCount = 0;
      let emptyCount = 0;
      let pendingBuffer = new Uint8Array(0);

      // Try block-by-block requests if enabled
      if (useBlockRequests) {
        received = await this._downloadWithBlockRequests(
          filename, fileSize, blockSize, chunks, onProgress, signal
        );
      } else {
        // Fallback: streaming mode (original logic)
        received = await this._downloadStreaming(
          fileSize, chunks, pendingBuffer, drainedPending, onProgress, signal
        );
      }

      // ── 5. Combine chunks ─────────────────────────
      const finalSize = Math.min(received, fileSize);
      const fileData = new Uint8Array(finalSize);
      let offset = 0;
      for (const chunk of chunks) {
        const n = Math.min(chunk.length, finalSize - offset);
        if (n <= 0) break;
        fileData.set(n === chunk.length ? chunk : chunk.slice(0, n), offset);
        offset += n;
      }

      this.logger.info(`Download complete: ${filename} (${offset} bytes)`);
      return fileData;

    } finally {
      // ── 6. Resume receive loop ────────────────────
      if (this.isConnected) this._startReceiveLoop();
    }
  }

  /**
   * Download using GET_FILE_BLOCK requests for each chunk.
   * @private
   */
  async _downloadWithBlockRequests(filename, fileSize, blockSize, chunks, onProgress, signal) {
    let offset = 0;
    let retryCount = 0;
    const maxRetries = 3;

    this.logger.debug(`Block download: requesting ${Math.ceil(fileSize / blockSize)} blocks`);

    while (offset < fileSize) {
      if (signal?.aborted) throw new Error('Download aborted');

      const remaining = fileSize - offset;
      const requestSize = Math.min(blockSize, remaining);

      // Build GET_FILE_BLOCK command: [filename][offset:4B][size:4B]
      const blockCmd = new Command(COMMANDS.GET_FILE_BLOCK);
      blockCmd.addString(filename);
      blockCmd.addU32(offset);
      blockCmd.addU32(requestSize);

      const blockMsg = blockCmd.build();
      await this.transport.send(blockMsg.serialize());

      // Read block response
      const rawData = await this.transport.receive();

      if (!rawData || rawData.length === 0) {
        retryCount++;
        if (retryCount >= maxRetries) {
          this.logger.warn(`Block at offset ${offset} failed after ${maxRetries} retries`);
          break;
        }
        this.logger.debug(`Empty response for block at ${offset}, retrying (${retryCount}/${maxRetries})`);
        continue;
      }

      retryCount = 0;

      // Parse response - could be protocol-wrapped or raw data
      let blockData;
      const { messages, remaining: leftover } = MessageBuffer.decodeAllWithRemainder(rawData);

      if (messages.length > 0) {
        // Protocol-wrapped response
        const pm = messages[0];

        // Check for error
        if (pm.command >= 0x8001 && pm.command <= 0x80FF) {
          throw new Error(`Block error at offset ${offset}: ${pm.getBodyAsString() || 'Unknown'}`);
        }

        // ACK response (0x8000) - request more data
        if (pm.command === 0x8000) {
          this.logger.debug(`ACK received at offset ${offset}, requesting next block`);
          continue;
        }

        blockData = pm.body;
      } else {
        // Raw data (no protocol framing)
        blockData = rawData;
      }

      if (blockData.length > 0) {
        chunks.push(blockData);
        offset += blockData.length;

        if (onProgress) onProgress(offset, fileSize);
        this.logger.debug(`Block received: ${blockData.length} bytes, total: ${offset}/${fileSize}`);
      }
    }

    return offset;
  }

  /**
   * Download using streaming mode (original logic).
   * @private
   */
  async _downloadStreaming(fileSize, chunks, pendingBuffer, drainedPending, onProgress, signal) {
    let received = 0;
    let transferCount = 0;
    let emptyCount = 0;
    let downloadStarted = false;
    let firstTransferPending = drainedPending;

    while (received < fileSize) {
      if (signal?.aborted) throw new Error('Download aborted');
      transferCount++;

      let rawData;
      if (firstTransferPending) {
        rawData = await this.transport.resolvePendingTransfer(firstTransferPending);
        firstTransferPending = null;
      } else {
        rawData = await this.transport.receive();
      }

      if (!rawData || rawData.length === 0) {
        emptyCount++;
        if (emptyCount >= 3) {
          this.logger.warn(`${emptyCount} consecutive empty reads, stopping`);
          break;
        }
        continue;
      }
      emptyCount = 0;

      // Merge with pending data
      let chunkData;
      if (pendingBuffer.length > 0) {
        chunkData = concatBuffers([pendingBuffer, rawData]);
        pendingBuffer = new Uint8Array(0);
      } else {
        chunkData = rawData;
      }

      // Decode protocol frames
      const { messages, remaining, isPartialPacket } = MessageBuffer.decodeAllWithRemainder(chunkData);

      // Process protocol messages
      for (const pm of messages) {
        if (!downloadStarted) {
          downloadStarted = true;
          this.logger.debug(`Download started (cmd=0x${pm.command.toString(16)})`);
        }

        if (pm.command >= 0x8001 && pm.command <= 0x80FF) {
          throw new Error(`Device error: ${pm.getBodyAsString() || 'Unknown'}`);
        }
        if (pm.command === 0x8000) continue;

        const bytesNeeded = fileSize - received;
        if (bytesNeeded <= 0) break;
        const data = pm.body.length > bytesNeeded ? pm.body.slice(0, bytesNeeded) : pm.body;
        chunks.push(data);
        received += data.length;
      }

      // Handle remaining bytes
      if (remaining.length > 0 && received < fileSize) {
        if (isPartialPacket) {
          pendingBuffer = remaining;
        } else if (downloadStarted || messages.length === 0) {
          const bytesNeeded = fileSize - received;
          const data = remaining.length > bytesNeeded ? remaining.slice(0, bytesNeeded) : remaining;
          chunks.push(data);
          received += data.length;
        }
      }

      if (onProgress) onProgress(received, fileSize);
      if (transferCount > 50000) break;
    }

    return received;
  }

  /**
   * Stream download directly to a WritableStream (for large files).
   *
   * @param {string} filename
   * @param {number} fileSize
   * @param {WritableStream} writableStream
   * @param {Object} [options]
   * @param {Function} [options.onProgress]
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<number>} total bytes written
   */
  async streamDownload(filename, fileSize, writableStream, options = {}) {
    if (!this.isConnected) throw new Error('Not connected');
    const { onProgress, signal } = options;
    const writer = writableStream.getWriter();

    this.logger.info(`Stream download: ${filename} (${fileSize} bytes)`);
    this._stopReceiveLoop();

    try {
      const { pendingTransfer: drainedPending } = await this.transport.drain();

      const cmd = new Command(COMMANDS.TRANSFER_FILE);
      cmd.addString(filename);
      const msg = cmd.build();
      await this.transport.send(msg.serialize());

      let received = 0, transferCount = 0, emptyCount = 0;
      let pendingBuffer = new Uint8Array(0);
      let downloadStarted = false;
      let firstTransferPending = drainedPending;

      while (received < fileSize) {
        if (signal?.aborted) throw new Error('Download aborted');
        transferCount++;

        let rawData;
        if (firstTransferPending) {
          rawData = await this.transport.resolvePendingTransfer(firstTransferPending);
          firstTransferPending = null;
        } else {
          rawData = await this.transport.receive();
        }

        if (!rawData || rawData.length === 0) {
          emptyCount++;
          if (emptyCount >= 3) break;
          continue;
        }
        emptyCount = 0;

        let chunkData;
        if (pendingBuffer.length > 0) {
          chunkData = new Uint8Array(pendingBuffer.length + rawData.length);
          chunkData.set(pendingBuffer, 0);
          chunkData.set(rawData, pendingBuffer.length);
          pendingBuffer = new Uint8Array(0);
        } else {
          chunkData = rawData;
        }

        const { messages, remaining, isPartialPacket } = MessageBuffer.decodeAllWithRemainder(chunkData);

        for (const pm of messages) {
          if (!downloadStarted) downloadStarted = true;
          if (pm.command >= 0x8001 && pm.command <= 0x80FF) {
            throw new Error(`Device error: ${pm.getBodyAsString() || 'Unknown'}`);
          }
          if (pm.command === 0x8000) continue;
          const bytesNeeded = fileSize - received;
          if (bytesNeeded <= 0) break;
          const data = pm.body.length > bytesNeeded ? pm.body.slice(0, bytesNeeded) : pm.body;
          await writer.write(data);
          received += data.length;
        }

        if (remaining.length > 0 && received < fileSize) {
          if (!downloadStarted && messages.length === 0 && !isPartialPacket) {
            downloadStarted = true;
            const bytesNeeded = fileSize - received;
            const data = remaining.length > bytesNeeded ? remaining.slice(0, bytesNeeded) : remaining;
            await writer.write(data);
            received += data.length;
          } else if (isPartialPacket) {
            pendingBuffer = remaining;
          } else if (downloadStarted) {
            const bytesNeeded = fileSize - received;
            const data = remaining.length > bytesNeeded ? remaining.slice(0, bytesNeeded) : remaining;
            await writer.write(data);
            received += data.length;
          }
        }

        if (onProgress) onProgress(received, fileSize);
        if (transferCount > 50000) break;
      }

      if (pendingBuffer.length > 0 && received < fileSize) {
        const bytesNeeded = fileSize - received;
        const data = pendingBuffer.length > bytesNeeded ? pendingBuffer.slice(0, bytesNeeded) : pendingBuffer;
        await writer.write(data);
        received += data.length;
      }

      this.logger.info(`Stream complete: ${filename} (${received} bytes)`);
      await writer.close();
      return received;

    } catch (error) {
      try { await writer.abort(error); } catch { /* ignore */ }
      throw error;
    } finally {
      if (this.isConnected) this._startReceiveLoop();
    }
  }

  /**
   * Download and save using File System Access API.
   *
   * @param {string} filename
   * @param {number} fileSize
   * @param {FileSystemFileHandle|null} [fileHandle=null]
   * @param {Object} [options]
   * @returns {Promise<boolean>}
   */
  async downloadToFile(filename, fileSize, fileHandle = null, options = {}) {
    const displayName = filename.replace(/\0+$/, '');

    if (!fileHandle && typeof window !== 'undefined' && 'showSaveFilePicker' in window) {
      try {
        fileHandle = await window.showSaveFilePicker({
          suggestedName: displayName,
          types: [{
            description: 'Audio Files',
            accept: { 'audio/x-hda': ['.hda'], 'audio/wav': ['.wav'] },
          }],
        });
      } catch (error) {
        if (error.name === 'AbortError') { this.logger.info('Save cancelled'); return false; }
        throw error;
      }
    }

    if (!fileHandle) throw new Error('File System Access API not available');

    const writable = await fileHandle.createWritable();
    await this.streamDownload(filename, fileSize, writable, options);
    return true;
  }

  // ════════════════════════════════════════════════
  //  Utility
  // ════════════════════════════════════════════════

  /** Create a new Command builder. */
  createCommand(commandId) {
    return new Command(commandId);
  }

  /** Get API status summary. */
  getStatus() {
    return {
      name: this.name,
      isConnected: this.isConnected,
      deviceInfo: this.deviceInfo,
      pendingRequests: this.pendingRequests.size,
    };
  }

  /** Get logger instance. */
  getLogger() { return this.logger; }

  /** Get handler registry. */
  getHandlers() { return this.handlers; }
}
