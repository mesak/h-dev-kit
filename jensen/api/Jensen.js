/**
 * @file Jensen.js
 * @description High-level API for Jensen device operations and features
 * 
 * Provides a comprehensive, user-friendly interface for interacting with Jensen devices.
 * Combines the protocol layer, handlers, and command builders into a cohesive API.
 */

const { Logger, LOG_LEVELS } = require('./Logger');
const { Command } = require('./Command');
const { COMMANDS, getCommandName, getCommandCategory } = require('../constants/commands');
const { RESPONSE_CODES, STATUS_MESSAGES } = require('../constants/statuses');
const { HandlerRegistry } = require('../handlers');
const { ProtocolMessage } = require('../protocol/message');

/**
 * Jensen - Main API class for device operations
 * @class
 */
class Jensen {
  /**
   * Create a new Jensen API instance
   * @param {Object} [options] - API configuration
   * @param {string} [options.name] - Device name
   * @param {Object} [options.transport] - Transport layer (must implement send/receive)
   * @param {Function} [options.onEvent] - Event callback handler
   * @param {Function} [options.onError] - Error callback handler
   * @param {number} [options.requestTimeout=5000] - Request timeout in ms
   * @param {boolean} [options.autoRetry=true] - Auto-retry on timeout
   * @param {number} [options.maxRetries=3] - Maximum retry attempts
   * @param {string} [options.logLevel='INFO'] - Log level (DEBUG, INFO, WARN, ERROR)
   */
  constructor(options = {}) {
    this.name = options.name || 'Jensen Device';
    this.transport = options.transport || null;
    this.onEvent = options.onEvent || (() => {});
    this.onError = options.onError || (() => {});
    this.requestTimeout = options.requestTimeout || 5000;
    this.autoRetry = options.autoRetry !== false;
    this.maxRetries = options.maxRetries || 3;

    // Initialize logging
    const logLevel = LOG_LEVELS[options.logLevel] || LOG_LEVELS.INFO;
    this.logger = new Logger({
      name: this.name,
      level: logLevel,
      onLog: this.handleLog.bind(this),
    });

    // Initialize handler registry
    this.handlers = new HandlerRegistry({
      sendCommand: this.sendCommand.bind(this),
      onError: this.handleError.bind(this),
      onEvent: this.handleEvent.bind(this),
    });

    // State management
    this.isConnected = false;
    this.deviceInfo = null;
    this.pendingRequests = new Map();
    this.requestSequence = 0;

    this.logger.info('Jensen API initialized');
  }

  /**
   * Internal log handler
   * @private
   */
  handleLog(entry) {
    // Can be extended for custom log processing
  }

  /**
   * Internal error handler
   * @private
   */
  handleError(error) {
    this.logger.error('Device error', { error: String(error) });
    this.onError(error);
  }

  /**
   * Internal event handler
   * @private
   */
  handleEvent(event) {
    this.logger.debug('Device event', { event: event.type });
    this.onEvent(event);
  }

  /**
   * Connect to the device
   * @returns {Promise<boolean>} True if connection successful
   */
  async connect() {
    if (!this.transport) {
      throw new Error('No transport layer configured');
    }

    try {
      this.logger.info('Connecting to device...');
      await this.transport.open?.();
      this.isConnected = true;
      this.logger.info('Connected to device successfully');
      return true;
    } catch (err) {
      this.logger.error('Connection failed', { error: err.message });
      throw err;
    }
  }

  /**
   * Disconnect from the device
   * @returns {Promise<boolean>} True if disconnection successful
   */
  async disconnect() {
    if (!this.isConnected) {
      return true;
    }

    try {
      this.logger.info('Disconnecting from device...');
      await this.transport.close?.();
      this.isConnected = false;
      this.logger.info('Disconnected from device');
      return true;
    } catch (err) {
      this.logger.error('Disconnection failed', { error: err.message });
      throw err;
    }
  }

  /**
   * Send a command to the device
   * @param {Command|ProtocolMessage} command - Command to send
   * @param {Object} [options] - Send options
   * @param {boolean} [options.expectResponse=true] - Whether to wait for response
   * @param {number} [options.timeout] - Override timeout
   * @returns {Promise<Object>} Response from device
   */
  async sendCommand(command, options = {}) {
    if (!this.isConnected) {
      throw new Error('Device not connected');
    }

    // Convert Command builder to ProtocolMessage if needed
    let message = command instanceof Command ? command.build() : command;

    if (!message || !message.serialize) {
      throw new Error('Invalid command format');
    }

    const { expectResponse = true, timeout = this.requestTimeout } = options;
    const sequence = message.sequence;

    this.logger.debug('Sending command', {
      command: message.metadata?.commandName || getCommandName(message.command),
      sequence,
      bodySize: message.body.length,
    });

    try {
      // Send the message
      const serialized = message.serialize();
      await this.transport.send(serialized);

      if (!expectResponse) {
        return { success: true, sequence };
      }

      // Wait for response
      return await this.waitForResponse(sequence, timeout);
    } catch (err) {
      this.logger.error('Command send failed', { error: err.message });
      throw err;
    }
  }

  /**
   * Wait for a device response
   * @private
   * @param {number} sequence - Expected sequence number
   * @param {number} timeout - Timeout in ms
   * @returns {Promise<Object>} Response data
   */
  async waitForResponse(sequence, timeout) {
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        this.pendingRequests.delete(sequence);
        reject(new Error(`Command timeout after ${timeout}ms`));
      }, timeout);

      this.pendingRequests.set(sequence, {
        resolve: (data) => {
          clearTimeout(timeoutId);
          this.pendingRequests.delete(sequence);
          resolve(data);
        },
        reject: (err) => {
          clearTimeout(timeoutId);
          this.pendingRequests.delete(sequence);
          reject(err);
        },
      });
    });
  }

  /**
   * Handle incoming device message
   * @param {ProtocolMessage} message - Incoming message
   */
  handleMessage(message) {
    try {
      const commandName = getCommandName(message.command);
      this.logger.debug('Received message', {
        command: commandName,
        sequence: message.sequence,
        bodySize: message.body.length,
      });

      // Route to handler
      const response = this.handlers.handleResponse(message.command, message);

      // Resolve pending request if waiting
      if (this.pendingRequests.has(message.sequence)) {
        const { resolve } = this.pendingRequests.get(message.sequence);
        resolve(response);
      }
    } catch (err) {
      this.logger.error('Message handling failed', { error: err.message });
    }
  }

  /**
   * Query device information
   * @returns {Promise<Object>} Device info (model, serial, firmware, etc.)
   */
  async getDeviceInfo() {
    try {
      const cmd = new Command(COMMANDS.QUERY_DEVICE_INFO);
      const response = await this.sendCommand(cmd);

      if (response.error) {
        throw new Error(`Failed to get device info: ${response.error}`);
      }

      this.deviceInfo = response;
      this.logger.info('Device info retrieved', { model: response.model });
      return response;
    } catch (err) {
      this.logger.error('Get device info failed', { error: err.message });
      throw err;
    }
  }

  /**
   * Get device status
   * @returns {Promise<Object>} Device status
   */
  async getDeviceStatus() {
    const cmd = new Command(COMMANDS.GET_DEVICE_STATUS);
    return this.sendCommand(cmd);
  }

  /**
   * Get device battery level
   * @returns {Promise<number>} Battery percentage (0-100)
   */
  async getBatteryLevel() {
    try {
      const cmd = new Command(COMMANDS.GET_DEVICE_BATTERY);
      const response = await this.sendCommand(cmd);

      if (response.error || response.status !== RESPONSE_CODES.SUCCESS) {
        throw new Error(`Failed to get battery level`);
      }

      this.logger.info('Battery level retrieved', { level: response.percentage });
      return response.percentage;
    } catch (err) {
      this.logger.error('Get battery failed', { error: err.message });
      throw err;
    }
  }

  /**
   * Get device storage information
   * @returns {Promise<Object>} Storage info (total, used, free)
   */
  async getStorageInfo() {
    const cmd = new Command(COMMANDS.GET_DEVICE_STORAGE);
    return this.sendCommand(cmd);
  }

  /**
   * Set device name
   * @param {string} name - New device name
   * @returns {Promise<Object>} Operation result
   */
  async setDeviceName(name) {
    try {
      const cmd = new Command(COMMANDS.SET_DEVICE_NAME);
      cmd.addString(name, { maxLength: 32 });

      const response = await this.sendCommand(cmd);

      if (response.status !== RESPONSE_CODES.SUCCESS) {
        throw new Error('Failed to set device name');
      }

      this.logger.info('Device name set', { name });
      return response;
    } catch (err) {
      this.logger.error('Set device name failed', { error: err.message });
      throw err;
    }
  }

  /**
   * Get device time
   * @returns {Promise<Date>} Current device time
   */
  async getDeviceTime() {
    const cmd = new Command(COMMANDS.GET_DEVICE_TIME);
    const response = await this.sendCommand(cmd);

    if (response.timestamp) {
      return new Date(response.timestamp);
    }
    return null;
  }

  /**
   * Set device time
   * @param {Date} [date] - Date to set (defaults to now)
   * @returns {Promise<Object>} Operation result
   */
  async setDeviceTime(date = new Date()) {
    const cmd = new Command(COMMANDS.SET_DEVICE_TIME);
    cmd.addDateTime(date);
    return this.sendCommand(cmd);
  }

  /**
   * List files on device
   * @param {string} [path='/'] - Directory path
   * @returns {Promise<Array>} List of files
   */
  async listFiles(path = '/') {
    try {
      const cmd = new Command(COMMANDS.LIST_FILES);
      cmd.addString(path);

      const response = await this.sendCommand(cmd);

      if (response.error) {
        throw new Error(`Failed to list files: ${response.error}`);
      }

      this.logger.info('Files listed', { path, count: response.files?.length || 0 });
      return response.files || [];
    } catch (err) {
      this.logger.error('List files failed', { error: err.message });
      throw err;
    }
  }

  /**
   * Delete file from device
   * @param {string} filePath - Path to file to delete
   * @returns {Promise<Object>} Operation result
   */
  async deleteFile(filePath) {
    try {
      const cmd = new Command(COMMANDS.DELETE_FILE);
      cmd.addString(filePath);

      const response = await this.sendCommand(cmd);

      if (response.status !== RESPONSE_CODES.SUCCESS) {
        throw new Error('Failed to delete file');
      }

      this.logger.info('File deleted', { path: filePath });
      return response;
    } catch (err) {
      this.logger.error('Delete file failed', { error: err.message });
      throw err;
    }
  }

  /**
   * Scan for Bluetooth devices
   * @param {Object} [options] - Scan options
   * @param {number} [options.duration=10000] - Scan duration in ms
   * @returns {Promise<Array>} Discovered Bluetooth devices
   */
  async scanBluetooth(options = {}) {
    try {
      const cmd = new Command(COMMANDS.SCAN_BLUETOOTH);
      const duration = Math.floor((options.duration || 10000) / 1000);
      cmd.addU16(duration);

      const response = await this.sendCommand(cmd);

      if (response.error) {
        throw new Error(`Bluetooth scan failed: ${response.error}`);
      }

      this.logger.info('Bluetooth scan completed', { devices: response.devices?.length || 0 });
      return response.devices || [];
    } catch (err) {
      this.logger.error('Bluetooth scan failed', { error: err.message });
      throw err;
    }
  }

  /**
   * Start device monitoring (realtime data streaming)
   * @param {Object} [options] - Monitoring options
   * @param {string} [options.type='all'] - Data type to monitor
   * @returns {Promise<Object>} Monitoring started confirmation
   */
  async startMonitoring(options = {}) {
    try {
      const cmd = new Command(COMMANDS.START_MONITORING);

      const response = await this.sendCommand(cmd);

      if (response.status !== RESPONSE_CODES.SUCCESS) {
        throw new Error('Failed to start monitoring');
      }

      this.logger.info('Device monitoring started', { type: options.type });
      return response;
    } catch (err) {
      this.logger.error('Start monitoring failed', { error: err.message });
      throw err;
    }
  }

  /**
   * Stop device monitoring
   * @returns {Promise<Object>} Monitoring stopped confirmation
   */
  async stopMonitoring() {
    try {
      const cmd = new Command(COMMANDS.STOP_MONITORING);
      const response = await this.sendCommand(cmd);

      if (response.status !== RESPONSE_CODES.SUCCESS) {
        throw new Error('Failed to stop monitoring');
      }

      this.logger.info('Device monitoring stopped');
      return response;
    } catch (err) {
      this.logger.error('Stop monitoring failed', { error: err.message });
      throw err;
    }
  }

  /**
   * Create a new command builder with this API instance context
   * @param {number|string} commandId - Command ID or name
   * @returns {Command} New Command builder instance
   */
  createCommand(commandId) {
    return new Command(commandId);
  }

  /**
   * Get API status and information
   * @returns {Object} Status information
   */
  getStatus() {
    return {
      name: this.name,
      isConnected: this.isConnected,
      deviceInfo: this.deviceInfo,
      logLevel: this.logger.level,
      pendingRequests: this.pendingRequests.size,
      handlers: Object.keys(this.handlers.handlers),
    };
  }

  /**
   * Get logger instance for advanced logging operations
   * @returns {Logger} Logger instance
   */
  getLogger() {
    return this.logger;
  }

  /**
   * Get handler registry for advanced handler operations
   * @returns {Object} Handler registry
   */
  getHandlers() {
    return this.handlers;
  }
}

module.exports = {
  Jensen,
};
