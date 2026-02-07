/**
 * @file deviceHandlers.js
 * @description Handlers for device information, status, time, and settings operations
 * 
 * This module manages command handlers for:
 * - Device information queries (model, serial, firmware)
 * - Device status and battery monitoring
 * - Time synchronization
 * - Storage information
 * - Device naming and identification
 */

const { COMMANDS } = require('../constants/commands');
const { RESPONSE_CODES } = require('../constants/statuses');

/**
 * Device Handlers - Manages device-specific command handling
 * @class
 */
class DeviceHandlers {
  /**
   * Create a new DeviceHandlers instance
   * @param {Object} options - Handler configuration
   * @param {Function} options.sendCommand - Function to send command to device
   * @param {Function} options.onError - Error callback
   */
  constructor(options = {}) {
    this.sendCommand = options.sendCommand || null;
    this.onError = options.onError || (() => {});
    this.handlers = {};
    this.registerHandlers();
  }

  /**
   * Register all device-specific command handlers
   * @private
   */
  registerHandlers() {
    this.handlers[COMMANDS.QUERY_DEVICE_INFO] = this.handleQueryDeviceInfo.bind(this);
    this.handlers[COMMANDS.GET_DEVICE_STATUS] = this.handleGetDeviceStatus.bind(this);
    this.handlers[COMMANDS.GET_DEVICE_TIME] = this.handleGetDeviceTime.bind(this);
    this.handlers[COMMANDS.SET_DEVICE_TIME] = this.handleSetDeviceTime.bind(this);
    this.handlers[COMMANDS.GET_DEVICE_BATTERY] = this.handleGetDeviceBattery.bind(this);
    this.handlers[COMMANDS.GET_DEVICE_STORAGE] = this.handleGetDeviceStorage.bind(this);
    this.handlers[COMMANDS.GET_DEVICE_NAME] = this.handleGetDeviceName.bind(this);
    this.handlers[COMMANDS.SET_DEVICE_NAME] = this.handleSetDeviceName.bind(this);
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
   * Handle QUERY_DEVICE_INFO command response
   * Extracts device model, serial number, firmware version, and hardware revision
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Parsed device info
   */
  handleQueryDeviceInfo(message) {
    if (!message || !message.body) {
      throw new Error('Invalid device info response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][Model(16B)][Serial(16B)][FWVersion(4B)][HWRevision(2B)]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Device info query failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    // Model string (null-terminated, 16 bytes max)
    const model = this.readString(body, offset, 16);
    offset += 16;

    // Serial number string (null-terminated, 16 bytes max)
    const serial = this.readString(body, offset, 16);
    offset += 16;

    // Firmware version (4 bytes: major.minor.patch.build)
    const fwMajor = body[offset];
    const fwMinor = body[offset + 1];
    const fwPatch = body[offset + 2];
    const fwBuild = body[offset + 3];
    offset += 4;
    const firmwareVersion = `${fwMajor}.${fwMinor}.${fwPatch}.${fwBuild}`;

    // Hardware revision (2 bytes)
    const hwRevision = (body[offset] << 8) | body[offset + 1];

    return {
      status,
      model,
      serial,
      firmwareVersion,
      hardwareRevision: hwRevision,
      timestamp: Date.now(),
    };
  }

  /**
   * Handle GET_DEVICE_STATUS command response
   * Retrieves current device operational status, connectivity, and health metrics
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Parsed device status
   */
  handleGetDeviceStatus(message) {
    if (!message || !message.body) {
      throw new Error('Invalid device status response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][OperationalStatus(1B)][ConnectionState(1B)][HealthScore(1B)][Uptime(4B)]
    const responseStatus = body[offset++];

    if (responseStatus !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Device status query failed with status: 0x${responseStatus.toString(16)}`);
      return { status: responseStatus, error: true };
    }

    const operationalStatus = body[offset++];
    const connectionState = body[offset++];
    const healthScore = body[offset++];

    // Uptime in seconds (4 bytes, big-endian)
    const uptime = (body[offset] << 24) | (body[offset + 1] << 16) | 
                   (body[offset + 2] << 8) | body[offset + 3];
    offset += 4;

    const statusMap = {
      0x00: 'idle',
      0x01: 'active',
      0x02: 'processing',
      0x03: 'error',
      0x04: 'sleeping',
    };

    const connectionMap = {
      0x00: 'disconnected',
      0x01: 'usb',
      0x02: 'bluetooth',
      0x03: 'wifi',
      0x04: 'multiple',
    };

    return {
      status: responseStatus,
      operational: statusMap[operationalStatus] || `unknown_0x${operationalStatus.toString(16)}`,
      connection: connectionMap[connectionState] || `unknown_0x${connectionState.toString(16)}`,
      health: healthScore,
      uptime: uptime, // seconds
      uptimeFormatted: this.formatUptime(uptime),
      timestamp: Date.now(),
    };
  }

  /**
   * Handle GET_DEVICE_TIME command response
   * Retrieves current device date/time
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Parsed device time
   */
  handleGetDeviceTime(message) {
    if (!message || !message.body) {
      throw new Error('Invalid device time response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][Year(2B)][Month(1B)][Day(1B)][Hour(1B)][Minute(1B)][Second(1B)]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Device time query failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    const year = (body[offset] << 8) | body[offset + 1];
    offset += 2;
    const month = body[offset++];
    const day = body[offset++];
    const hour = body[offset++];
    const minute = body[offset++];
    const second = body[offset++];

    const deviceDate = new Date(year, month - 1, day, hour, minute, second);

    return {
      status,
      year,
      month,
      day,
      hour,
      minute,
      second,
      date: deviceDate,
      iso: deviceDate.toISOString(),
      timestamp: Date.now(),
    };
  }

  /**
   * Handle SET_DEVICE_TIME command response
   * Confirms time synchronization was successful
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Set time result
   */
  handleSetDeviceTime(message) {
    if (!message || !message.body) {
      throw new Error('Invalid set time response: missing message body');
    }

    const body = message.body;
    const status = body[0];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Set device time failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    return {
      status,
      success: true,
      message: 'Device time synchronized successfully',
      timestamp: Date.now(),
    };
  }

  /**
   * Handle GET_DEVICE_BATTERY command response
   * Retrieves battery status including level, health, and charging state
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Parsed battery information
   */
  handleGetDeviceBattery(message) {
    if (!message || !message.body) {
      throw new Error('Invalid battery response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][Level(1B)][Health(1B)][ChargingState(1B)][Voltage(2B)][Current(2B)]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Battery query failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    const level = body[offset++];
    const health = body[offset++];
    const chargingState = body[offset++];
    const voltage = (body[offset] << 8) | body[offset + 1];
    offset += 2;
    const current = (body[offset] << 8) | body[offset + 1];

    const chargingMap = {
      0x00: 'discharging',
      0x01: 'charging',
      0x02: 'full',
      0x03: 'error',
      0x04: 'unknown',
    };

    const healthMap = {
      0x00: 'unknown',
      0x01: 'good',
      0x02: 'overheat',
      0x03: 'dead',
      0x04: 'overvoltage',
      0x05: 'unspecified',
      0x06: 'cold',
    };

    return {
      status,
      level: level, // percentage
      health: healthMap[health] || `unknown_0x${health.toString(16)}`,
      charging: chargingMap[chargingState] || `unknown_0x${chargingState.toString(16)}`,
      voltage: voltage, // millivolts
      current: current, // milliamps
      timestamp: Date.now(),
    };
  }

  /**
   * Handle GET_DEVICE_STORAGE command response
   * Retrieves storage capacity and usage information
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Parsed storage information
   */
  handleGetDeviceStorage(message) {
    if (!message || !message.body) {
      throw new Error('Invalid storage response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][Total(4B)][Used(4B)][Free(4B)]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Storage query failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    // Storage sizes in bytes (4 bytes each, big-endian)
    const total = this.read32BE(body, offset);
    offset += 4;
    const used = this.read32BE(body, offset);
    offset += 4;
    const free = this.read32BE(body, offset);

    return {
      status,
      total: total,
      used: used,
      free: free,
      percentUsed: total > 0 ? Math.round((used / total) * 100) : 0,
      totalMB: (total / 1024 / 1024).toFixed(2),
      usedMB: (used / 1024 / 1024).toFixed(2),
      freeMB: (free / 1024 / 1024).toFixed(2),
      timestamp: Date.now(),
    };
  }

  /**
   * Handle GET_DEVICE_NAME command response
   * Retrieves the current device name/identifier
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Device name
   */
  handleGetDeviceName(message) {
    if (!message || !message.body) {
      throw new Error('Invalid device name response: missing message body');
    }

    const body = message.body;
    const status = body[0];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Get device name failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    const name = this.readString(body, 1, body.length - 1);

    return {
      status,
      name,
      timestamp: Date.now(),
    };
  }

  /**
   * Handle SET_DEVICE_NAME command response
   * Confirms device name was set successfully
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Set name result
   */
  handleSetDeviceName(message) {
    if (!message || !message.body) {
      throw new Error('Invalid set device name response: missing message body');
    }

    const body = message.body;
    const status = body[0];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Set device name failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    return {
      status,
      success: true,
      message: 'Device name updated successfully',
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

  /**
   * Format uptime in human-readable format
   * @private
   * @param {number} seconds - Uptime in seconds
   * @returns {string} Formatted uptime string
   */
  formatUptime(seconds) {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${days}d ${hours}h ${minutes}m ${secs}s`;
  }
}

module.exports = DeviceHandlers;
