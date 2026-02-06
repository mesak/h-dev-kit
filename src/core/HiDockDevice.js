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
        const messages = await this.receive();

        if (messages.length > 0) {
            const files = FileListParser.parse(messages[0].body);
            this.logger.info(`Found ${files.length} files`);
            return files;
        }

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

        // Send download command
        const body = new TextEncoder().encode(filename);
        await this.sendCommand(COMMANDS.TRANSFER_FILE, body);

        // Receive file data
        const chunks = [];
        let received = 0;

        while (received < fileSize) {
            // Check for abort
            if (signal?.aborted) {
                throw new Error('Download aborted');
            }

            const result = await this.device.transferIn(
                PROTOCOL.ENDPOINT_IN,
                PROTOCOL.BUFFER_SIZE
            );

            if (!result.data || result.data.byteLength === 0) {
                break;
            }

            const chunk = new Uint8Array(result.data.buffer);
            chunks.push(chunk);
            received += chunk.length;

            if (onProgress) {
                onProgress(received, fileSize);
            }
        }

        // Combine chunks
        const fileData = new Uint8Array(received);
        let offset = 0;
        for (const chunk of chunks) {
            fileData.set(chunk, offset);
            offset += chunk.length;
        }

        this.logger.info(`Download complete: ${filename} (${received} bytes)`);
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
            // Send download command
            const body = new TextEncoder().encode(filename);
            await this.sendCommand(COMMANDS.TRANSFER_FILE, body);

            let received = 0;

            while (received < fileSize) {
                if (signal?.aborted) {
                    throw new Error('Download aborted');
                }

                const result = await this.device.transferIn(
                    PROTOCOL.ENDPOINT_IN,
                    PROTOCOL.BUFFER_SIZE
                );

                if (!result.data || result.data.byteLength === 0) {
                    break;
                }

                const chunk = new Uint8Array(result.data.buffer);
                await writer.write(chunk);
                received += chunk.length;

                if (onProgress) {
                    onProgress(received, fileSize);
                }
            }

            this.logger.info(`Stream complete: ${filename} (${received} bytes)`);
            await writer.close();
            return received;
        } catch (error) {
            // Abort the writer to discard partial data (if supported)
            this.logger.warn(`Stream download interrupted: ${error.message}`);
            try {
                await writer.abort(error);
            } catch (e) {
                // Ignore errors during abort (e.g. if already closed)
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
        // If no handle provided, prompt user
        if (!fileHandle && 'showSaveFilePicker' in window) {
            try {
                fileHandle = await window.showSaveFilePicker({
                    suggestedName: filename,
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
