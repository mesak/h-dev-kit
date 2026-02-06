/**
 * HiDockDevice
 * 
 * Represents a single connected HiDock device.
 * Provides high-level API for device interaction including file listing and download.
 */

import { PROTOCOL } from '../constants/protocol.js';
import { COMMANDS } from '../constants/commands.js';
import { Command } from '../protocol/Command.js';
import { PacketCodec } from '../protocol/PacketCodec.js';
import { FileListParser } from '../parsers/FileListParser.js';
import { Logger, LogLevel } from '../utils/Logger.js';

/**
 * @typedef {Object} DeviceInfo
 * @property {string} serialNumber - Device serial number
 * @property {string} productName - Device product name
 * @property {number} vendorId - USB Vendor ID
 * @property {number} productId - USB Product ID
 */

/**
 * @typedef {Object} FileEntry
 * @property {string} name - Filename
 * @property {number} size - File size in bytes
 * @property {Date|null} date - Parsed date
 */

/**
 * @typedef {Object} DownloadOptions
 * @property {Function} [onProgress] - Progress callback (received, total) => void
 * @property {AbortSignal} [signal] - AbortSignal for cancellation
 */

export class HiDockDevice {
    /**
     * Create a HiDockDevice instance
     * @param {USBDevice} usbDevice - The WebUSB device object
     * @param {Object} [options] - Configuration options
     * @param {Logger} [options.logger] - Logger instance
     */
    constructor(usbDevice, options = {}) {
        /** @type {USBDevice} */
        this.device = usbDevice;

        /** @type {Logger} */
        this.logger = options.logger || new Logger('HiDockDevice');

        /** @type {number} */
        this.sequence = 0;

        /** @type {boolean} */
        this.initialized = false;

        /** @type {Uint8Array} */
        this.receiveBuffer = new Uint8Array(0);

        /** @private */
        this._receiveLoopActive = false;
        /** @private */
        this._receiveLoopPromise = null;
    }

    // ==================== Connection Management ====================

    /**
     * Initialize the device connection
     * Opens the device, selects configuration, and claims interface.
     * @returns {Promise<void>}
     */
    async connect() {
        if (this.initialized) {
            this.logger.warn('Device already initialized');
            return;
        }

        this.logger.info(`Connecting to ${this.device.productName}...`);

        try {
            // Open device
            await this.device.open();

            // Select configuration
            if (this.device.configuration === null) {
                await this.device.selectConfiguration(PROTOCOL.CONFIGURATION);
            }

            // Claim interface
            await this.device.claimInterface(PROTOCOL.INTERFACE);

            // Select alternate interface if needed
            if (PROTOCOL.ALT_INTERFACE !== 0) {
                await this.device.selectAlternateInterface(
                    PROTOCOL.INTERFACE,
                    PROTOCOL.ALT_INTERFACE
                );
            }

            this.initialized = true;
            this.logger.info(`Connected to ${this.device.productName}`);
        } catch (error) {
            this.logger.error('Connection failed:', error);
            throw error;
        }
    }

    /**
     * Close the device connection
     * @returns {Promise<void>}
     */
    async disconnect() {
        this._receiveLoopActive = false;

        if (this.device && this.device.opened) {
            try {
                await this.device.releaseInterface(PROTOCOL.INTERFACE);
                await this.device.close();
                this.logger.info('Device disconnected');
            } catch (error) {
                this.logger.error('Error during disconnect:', error);
            } finally {
                this.initialized = false;
            }
        } else {
            this.initialized = false;
        }
    }

    /**
     * Check if device is connected and ready
     * @returns {boolean}
     */
    get isConnected() {
        return this.initialized && this.device.opened;
    }

    // ==================== Low-Level Communication ====================

    /**
     * Send a command to the device
     * @param {number} commandId - Command ID from COMMANDS
     * @param {Uint8Array|null} [body=null] - Optional payload
     * @returns {Promise<void>}
     */
    async sendCommand(commandId, body = null) {
        if (!this.initialized) {
            throw new Error('Device not initialized');
        }

        this.sequence++;
        const command = new Command(commandId, this.sequence, body);
        const packet = command.build();

        this.logger.debug(`Sending command 0x${commandId.toString(16)}, seq=${this.sequence}`);

        await this.device.transferOut(PROTOCOL.ENDPOINT_OUT, packet);
    }

    /**
     * Receive data from the device
     * @param {number} [timeout=5000] - Read timeout in ms
     * @returns {Promise<Message[]>} Array of received messages
     */
    async receive(timeout = 5000) {
        if (!this.initialized) {
            throw new Error('Device not initialized');
        }

        try {
            const result = await this.device.transferIn(
                PROTOCOL.ENDPOINT_IN,
                PROTOCOL.BUFFER_SIZE
            );

            if (!result.data || result.data.byteLength === 0) {
                return [];
            }

            const data = new Uint8Array(result.data.buffer);
            return PacketCodec.decodeAll(data);
        } catch (error) {
            if (error.name === 'NetworkError' || error.name === 'AbortError') {
                return [];
            }
            throw error;
        }
    }

    // ==================== Device Information ====================

    /**
     * Get device information
     * @param {number} [retries=5] - Number of retry attempts
     * @returns {Promise<DeviceInfo>}
     */
    async getDeviceInfo(retries = 5) {
        for (let i = 0; i < retries; i++) {
            await this.sendCommand(COMMANDS.AUTH);
            const messages = await this.receive();

            if (messages.length > 0) {
                const serialNumber = messages[0].getBodyAsString();
                return {
                    serialNumber,
                    productName: this.device.productName,
                    vendorId: this.device.vendorId,
                    productId: this.device.productId
                };
            }

            await new Promise(r => setTimeout(r, 100));
        }

        throw new Error('Failed to get device info after retries');
    }

    // ==================== USB Buffer Management ====================

    /**
     * Drain stale data from the USB IN buffer.
     * Previous commands (getDeviceInfo, getFileList) may leave residual data
     * in the USB driver's read buffer. This must be consumed BEFORE sending
     * a new command, otherwise stale data gets mixed with the response.
     *
     * Uses Promise.race with a timeout: if transferIn doesn't resolve within
     * the timeout, the buffer is considered empty. The pending transferIn is
     * preserved and returned so the caller can reuse it as the first read.
     *
     * @param {number} [timeout=100] - Timeout in ms to wait for stale data
     * @returns {Promise<{ pendingTransfer: Promise|null, drained: number }>}
     *   - pendingTransfer: a pending transferIn promise to reuse, or null
     *   - drained: number of stale transfers consumed
     */
    async drainStaleData(timeout = 100) {
        let pendingTransfer = null;
        let drained = 0;
        const DRAIN_SENTINEL = '__drain_timeout__';

        while (drained < 10) {
            const transferPromise = pendingTransfer ||
                this.device.transferIn(PROTOCOL.ENDPOINT_IN, PROTOCOL.BUFFER_SIZE);
            pendingTransfer = null;

            const timeoutPromise = new Promise(resolve =>
                setTimeout(() => resolve(DRAIN_SENTINEL), timeout)
            );

            const raceResult = await Promise.race([transferPromise, timeoutPromise]);

            if (raceResult === DRAIN_SENTINEL) {
                // No data within timeout — buffer is empty.
                // Keep the still-pending transferIn for the caller to reuse.
                pendingTransfer = transferPromise;
                break;
            }

            // Data arrived — it's stale (no command was pending)
            if (raceResult.data && raceResult.data.byteLength > 0) {
                drained++;
                this.logger.warn(`Drain: discarded ${raceResult.data.byteLength} stale bytes (round ${drained})`);
            } else {
                // Empty result — buffer is empty
                break;
            }
        }

        if (drained > 0) {
            this.logger.info(`Drained ${drained} stale USB transfer(s)`);
        }

        return { pendingTransfer, drained };
    }

    // ==================== File Operations ====================

    /**
     * Get list of files on the device
     * @returns {Promise<FileEntry[]>}
     */
    async getFileList() {
        if (!this.initialized) {
            throw new Error('Device not initialized');
        }

        this.logger.info('Getting file list...');

        await this.sendCommand(COMMANDS.GET_FILE_LIST);
        const expectedSeq = this.sequence;

        // Read responses — device may send data across multiple USB transfers.
        // Keep reading until we find a response body with file data.
        let fileData = null;
        let attempts = 0;

        while (attempts < 10) {
            attempts++;
            const messages = await this.receive();

            if (messages.length === 0) break; // No more data

            for (const msg of messages) {
                if (msg.id === 0x8001) {
                    this.logger.warn('Device returned error for GET_FILE_LIST');
                    break;
                }
                // Use the first message body that has substantial data
                if (msg.body && msg.body.length > 4 && !fileData) {
                    fileData = msg.body;
                }
            }

            if (fileData) break;
        }

        if (fileData) {
            const files = FileListParser.parse(fileData);
            this.logger.info(`Found ${files.length} files`);
            return files;
        }

        this.logger.warn('No file list data received');
        return [];
    }

    /**
     * Download a file from the device
     * @param {string} filename - Name of file on device
     * @param {number} fileSize - Expected file size in bytes
     * @param {DownloadOptions} [options={}] - Download options
     * @returns {Promise<Uint8Array>} File data
     */
    async downloadFile(filename, fileSize, options = {}) {
        if (!this.initialized) {
            throw new Error('Device not initialized');
        }

        const { onProgress, signal } = options;

        this.logger.info(`Downloading: ${filename} (${FileListParser.formatSize(fileSize)})`);

        // Step 1: Drain stale data from USB buffer BEFORE sending the command.
        // Previous commands (getDeviceInfo, getFileList) may have left residual
        // responses in the USB driver's read buffer. If not drained, they get
        // mixed with our download data and cause corruption or hangs.
        const { pendingTransfer: drainedPending } = await this.drainStaleData();

        // Step 2: Send download command
        const body = new TextEncoder().encode(filename);
        await this.sendCommand(COMMANDS.TRANSFER_FILE, body);
        this.logger.debug(`TRANSFER_FILE sent, seq=${this.sequence}`);

        // Step 3: Receive file data
        const chunks = [];
        let received = 0;
        let transferCount = 0;
        let pendingBuffer = new Uint8Array(0);
        let downloadStarted = false;
        let emptyCount = 0;
        let firstTransferPending = drainedPending; // Reuse the drain's pending transferIn

        while (received < fileSize) {
            // Check for abort
            if (signal?.aborted) {
                throw new Error('Download aborted');
            }

            transferCount++;

            // First iteration may reuse the pending transferIn from drain step
            let result;
            if (firstTransferPending) {
                result = await firstTransferPending;
                firstTransferPending = null;
            } else {
                result = await this.device.transferIn(
                    PROTOCOL.ENDPOINT_IN,
                    PROTOCOL.BUFFER_SIZE
                );
            }

            if (!result.data || result.data.byteLength === 0) {
                emptyCount++;
                if (emptyCount >= 3) {
                    this.logger.warn(`Transfer #${transferCount}: ${emptyCount} consecutive empty reads, stopping`);
                    break;
                }
                this.logger.debug(`Transfer #${transferCount}: empty data, retry ${emptyCount}/3`);
                continue;
            }
            emptyCount = 0;

            const rawData = new Uint8Array(result.data.buffer);
            this.logger.debug(`Transfer #${transferCount}: got ${rawData.length} bytes`);

            // Prepend any pending data from previous transfer
            let chunkData;
            if (pendingBuffer.length > 0) {
                chunkData = new Uint8Array(pendingBuffer.length + rawData.length);
                chunkData.set(pendingBuffer, 0);
                chunkData.set(rawData, pendingBuffer.length);
                pendingBuffer = new Uint8Array(0);
            } else {
                chunkData = rawData;
            }

            // Try to decode as protocol packets
            const { messages, remaining, isPartialPacket } = PacketCodec.decodeAllWithRemainder(chunkData);

            // Process protocol messages
            for (const msg of messages) {
                if (!downloadStarted) {
                    downloadStarted = true;
                    this.logger.debug(`Download started (cmd=0x${msg.id.toString(16)}, seq=${msg.sequence})`);
                }

                if (msg.id === 0x8001) {
                    const errorMsg = msg.getBodyAsString() || 'Unknown device error';
                    throw new Error(`Device error during download: ${errorMsg}`);
                }
                if (msg.id === 0x8000) {
                    this.logger.debug('ACK received');
                    continue;
                }
                const bytesNeeded = fileSize - received;
                if (bytesNeeded <= 0) break;
                const data = msg.body.length > bytesNeeded ? msg.body.slice(0, bytesNeeded) : msg.body;
                chunks.push(data);
                received += data.length;
                this.logger.debug(`Data packet 0x${msg.id.toString(16)}: ${data.length} bytes`);
            }

            // Handle remaining bytes
            if (remaining.length > 0 && received < fileSize) {
                if (!downloadStarted) {
                    // No protocol messages decoded yet in this transfer.
                    // CRITICAL: Do NOT buffer partial packets before download starts!
                    // Stale partial headers create "ghost packets" with huge claimed
                    // body lengths that swallow all real download data.
                    if (messages.length === 0 && !isPartialPacket) {
                        // Pure raw data — device may send file data without framing
                        downloadStarted = true;
                        const bytesNeeded = fileSize - received;
                        const data = remaining.length > bytesNeeded ? remaining.slice(0, bytesNeeded) : remaining;
                        chunks.push(data);
                        received += data.length;
                        this.logger.debug(`Raw file data (no protocol): ${data.length} bytes`);
                    } else {
                        this.logger.warn(`Discarding ${remaining.length} bytes (pre-download partial, not buffered)`);
                    }
                } else if (isPartialPacket) {
                    pendingBuffer = remaining;
                    this.logger.debug(`Buffered ${remaining.length} bytes (partial packet)`);
                } else {
                    const bytesNeeded = fileSize - received;
                    const data = remaining.length > bytesNeeded ? remaining.slice(0, bytesNeeded) : remaining;
                    chunks.push(data);
                    received += data.length;
                    this.logger.debug(`Raw file data: ${data.length} bytes`);
                }
            }

            if (onProgress) {
                onProgress(received, fileSize);
            }

            // Safety limit
            if (transferCount > 50000) {
                this.logger.error('Transfer count exceeded limit');
                break;
            }
        }

        // Flush any remaining buffered data
        if (pendingBuffer.length > 0 && received < fileSize) {
            this.logger.debug(`Flushing ${pendingBuffer.length} bytes from pending buffer`);
            const bytesNeeded = fileSize - received;
            const data = pendingBuffer.length > bytesNeeded ? pendingBuffer.slice(0, bytesNeeded) : pendingBuffer;
            chunks.push(data);
            received += data.length;
        }

        this.logger.info(`Download loop finished: ${transferCount} transfers, ${received}/${fileSize} bytes`);

        // Combine chunks
        const finalSize = Math.min(received, fileSize);
        const fileData = new Uint8Array(finalSize);
        let offset = 0;
        for (const chunk of chunks) {
            const bytesToCopy = Math.min(chunk.length, finalSize - offset);
            if (bytesToCopy <= 0) break;
            fileData.set(bytesToCopy === chunk.length ? chunk : chunk.slice(0, bytesToCopy), offset);
            offset += bytesToCopy;
        }

        this.logger.info(`Download complete: ${filename} (${offset} bytes)`);
        return fileData;
    }

    /**
     * Stream download a file directly to a WritableStream
     * Ideal for large files to avoid memory issues.
     * 
     * @param {string} filename - Name of file on device
     * @param {number} fileSize - Expected file size in bytes
     * @param {WritableStream} writableStream - Destination stream
     * @param {DownloadOptions} [options={}] - Download options
     * @returns {Promise<number>} Total bytes written
     */
    async streamDownload(filename, fileSize, writableStream, options = {}) {
        if (!this.initialized) {
            throw new Error('Device not initialized');
        }

        const { onProgress, signal } = options;
        const writer = writableStream.getWriter();

        this.logger.info(`Streaming download: ${filename} (${FileListParser.formatSize(fileSize)})`);

        try {
            // Step 1: Drain stale USB buffer data
            const { pendingTransfer: drainedPending } = await this.drainStaleData();

            // Step 2: Send download command
            const body = new TextEncoder().encode(filename);
            await this.sendCommand(COMMANDS.TRANSFER_FILE, body);
            this.logger.debug(`TRANSFER_FILE sent, seq=${this.sequence}`);

            let received = 0;
            let transferCount = 0;
            let pendingBuffer = new Uint8Array(0);
            let downloadStarted = false;
            let emptyCount = 0;
            let firstTransferPending = drainedPending;

            while (received < fileSize) {
                if (signal?.aborted) {
                    throw new Error('Download aborted');
                }

                transferCount++;

                let result;
                if (firstTransferPending) {
                    result = await firstTransferPending;
                    firstTransferPending = null;
                } else {
                    result = await this.device.transferIn(
                        PROTOCOL.ENDPOINT_IN,
                        PROTOCOL.BUFFER_SIZE
                    );
                }

                if (!result.data || result.data.byteLength === 0) {
                    emptyCount++;
                    if (emptyCount >= 3) {
                        this.logger.warn(`${emptyCount} consecutive empty reads, stopping`);
                        break;
                    }
                    continue;
                }
                emptyCount = 0;

                const rawData = new Uint8Array(result.data.buffer);

                // Merge with any pending data from previous transfer
                let chunkData;
                if (pendingBuffer.length > 0) {
                    chunkData = new Uint8Array(pendingBuffer.length + rawData.length);
                    chunkData.set(pendingBuffer, 0);
                    chunkData.set(rawData, pendingBuffer.length);
                    pendingBuffer = new Uint8Array(0);
                } else {
                    chunkData = rawData;
                }

                // Parse protocol packets
                const { messages, remaining, isPartialPacket } = PacketCodec.decodeAllWithRemainder(chunkData);

                for (const msg of messages) {
                    if (!downloadStarted) {
                        downloadStarted = true;
                        this.logger.debug(`Download started (cmd=0x${msg.id.toString(16)}, seq=${msg.sequence})`);
                    }

                    if (msg.id === 0x8001) {
                        const errorMsg = msg.getBodyAsString() || 'Unknown device error';
                        throw new Error(`Device error during download: ${errorMsg}`);
                    }
                    if (msg.id === 0x8000) continue;
                    const bytesNeeded = fileSize - received;
                    if (bytesNeeded <= 0) break;
                    const data = msg.body.length > bytesNeeded ? msg.body.slice(0, bytesNeeded) : msg.body;
                    await writer.write(data);
                    received += data.length;
                }

                if (remaining.length > 0 && received < fileSize) {
                    if (!downloadStarted) {
                        if (messages.length === 0 && !isPartialPacket) {
                            downloadStarted = true;
                            const bytesNeeded = fileSize - received;
                            const data = remaining.length > bytesNeeded ? remaining.slice(0, bytesNeeded) : remaining;
                            await writer.write(data);
                            received += data.length;
                        } else {
                            this.logger.warn(`Discarding ${remaining.length} bytes (pre-download partial)`);
                        }
                    } else if (isPartialPacket) {
                        pendingBuffer = remaining;
                    } else {
                        const bytesNeeded = fileSize - received;
                        const data = remaining.length > bytesNeeded ? remaining.slice(0, bytesNeeded) : remaining;
                        await writer.write(data);
                        received += data.length;
                    }
                }

                if (onProgress) {
                    onProgress(received, fileSize);
                }

                // Safety limit
                if (transferCount > 50000) {
                    this.logger.error('Stream transfer count exceeded limit');
                    break;
                }
            }

            // Flush any remaining buffered data
            if (pendingBuffer.length > 0 && received < fileSize) {
                this.logger.debug(`Flushing ${pendingBuffer.length} bytes from pending buffer`);
                const bytesNeeded = fileSize - received;
                const data = pendingBuffer.length > bytesNeeded ? pendingBuffer.slice(0, bytesNeeded) : pendingBuffer;
                await writer.write(data);
                received += data.length;
            }

            this.logger.info(`Stream complete: ${filename} (${received} bytes)`);
            await writer.close();
            return received;
        } catch (error) {
            this.logger.warn(`Stream download interrupted: ${error.message}`);
            try {
                await writer.abort(error);
            } catch (e) {
                // Ignore errors during abort
            }
            throw error;
        }
    }

    /**
     * Download a file and save using File System Access API
     * @param {string} filename - Name of file on device
     * @param {number} fileSize - File size in bytes
     * @param {FileSystemFileHandle|null} [fileHandle=null] - Optional file handle
     * @param {DownloadOptions} [options={}] - Download options
     * @returns {Promise<boolean>} Success status
     */
    async downloadToFile(filename, fileSize, fileHandle = null, options = {}) {
        // Clean filename for save dialog (remove null terminators)
        const displayName = filename.replace(/\0+$/, '');

        // If no handle provided, prompt user
        if (!fileHandle && 'showSaveFilePicker' in window) {
            try {
                fileHandle = await window.showSaveFilePicker({
                    suggestedName: displayName,
                    types: [{
                        description: 'Audio Files',
                        accept: {
                            'audio/x-hda': ['.hda'],
                            'audio/wav': ['.wav']
                        }
                    }]
                });
            } catch (error) {
                if (error.name === 'AbortError') {
                    this.logger.info('Save cancelled by user');
                    return false;
                }
                throw error;
            }
        }

        if (!fileHandle) {
            throw new Error('File System Access API not available');
        }

        const writable = await fileHandle.createWritable();
        await this.streamDownload(filename, fileSize, writable, options);
        return true;
    }
}
