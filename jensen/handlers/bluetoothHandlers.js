/**
 * @file bluetoothHandlers.js
 * @description Handlers for Bluetooth device operations and connectivity management
 * 
 * This module manages command handlers for:
 * - Bluetooth device scanning and discovery
 * - Device pairing and unpairing
 * - Connection and disconnection management
 * - Bluetooth status and signal strength monitoring
 * - Paired device listing and management
 */

const { COMMANDS } = require('../constants/commands');
const { RESPONSE_CODES } = require('../constants/statuses');

/**
 * Bluetooth Handlers - Manages Bluetooth-related command handling
 * @class
 */
class BluetoothHandlers {
  /**
   * Create a new BluetoothHandlers instance
   * @param {Object} options - Handler configuration
   * @param {Function} options.sendCommand - Function to send command to device
   * @param {Function} options.onError - Error callback
   * @param {Function} options.onDeviceDiscovered - Callback for device discovery
   * @param {Function} options.onConnectionChanged - Callback for connection state changes
   */
  constructor(options = {}) {
    this.sendCommand = options.sendCommand || null;
    this.onError = options.onError || (() => {});
    this.onDeviceDiscovered = options.onDeviceDiscovered || (() => {});
    this.onConnectionChanged = options.onConnectionChanged || (() => {});
    this.handlers = {};
    this.activeScans = new Map();
    this.connectedDevices = new Map();
    this.registerHandlers();
  }

  /**
   * Register all Bluetooth-specific command handlers
   * @private
   */
  registerHandlers() {
    this.handlers[COMMANDS.SCAN_BLUETOOTH] = this.handleScanBluetooth.bind(this);
    this.handlers[COMMANDS.CONNECT_BLUETOOTH] = this.handleConnectBluetooth.bind(this);
    this.handlers[COMMANDS.DISCONNECT_BLUETOOTH] = this.handleDisconnectBluetooth.bind(this);
    this.handlers[COMMANDS.GET_BLUETOOTH_STATUS] = this.handleGetBluetoothStatus.bind(this);
    this.handlers[COMMANDS.LIST_PAIRED_DEVICES] = this.handleListPairedDevices.bind(this);
    this.handlers[COMMANDS.PAIR_DEVICE] = this.handlePairDevice.bind(this);
    this.handlers[COMMANDS.UNPAIR_DEVICE] = this.handleUnpairDevice.bind(this);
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
   * Handle SCAN_BLUETOOTH command response
   * Processes Bluetooth device discovery scan results
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Parsed scan results
   */
  handleScanBluetooth(message) {
    if (!message || !message.body) {
      throw new Error('Invalid Bluetooth scan response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][ScanId(2B)][DeviceCount(1B)][(MAC(6B)][Name(32B)][RSSI(1B)][Type(1B))...]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS && status !== RESPONSE_CODES.IN_PROGRESS) {
      this.onError(`Bluetooth scan failed with status: 0x${status.toString(16)}`);
      return { status, error: true, devices: [] };
    }

    const scanId = (body[offset] << 8) | body[offset + 1];
    offset += 2;

    const deviceCount = body[offset++];
    const devices = [];

    for (let i = 0; i < deviceCount; i++) {
      // MAC address (6 bytes)
      const mac = this.formatMAC(body.slice(offset, offset + 6));
      offset += 6;

      // Device name (null-terminated, 32 bytes)
      const name = this.readString(body, offset, 32);
      offset += 32;

      // RSSI - signal strength (signed byte)
      const rssi = this.readSignedByte(body[offset++]);

      // Device type (1 byte)
      const type = body[offset++];

      const typeMap = {
        0x00: 'classic',
        0x01: 'ble',
        0x02: 'unknown',
      };

      devices.push({
        mac: mac,
        name: name || `Unknown-${mac.substr(-5)}`,
        rssi: rssi,
        signalStrength: this.rssiToPercentage(rssi),
        type: typeMap[type] || `unknown_0x${type.toString(16)}`,
        timestamp: Date.now(),
      });

      this.onDeviceDiscovered({
        mac,
        name,
        rssi,
        type,
      });
    }

    return {
      status,
      scanId,
      devices: devices,
      inProgress: status === RESPONSE_CODES.IN_PROGRESS,
      complete: status === RESPONSE_CODES.SUCCESS,
      timestamp: Date.now(),
    };
  }

  /**
   * Handle CONNECT_BLUETOOTH command response
   * Confirms Bluetooth device connection status
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Connection status
   */
  handleConnectBluetooth(message) {
    if (!message || !message.body) {
      throw new Error('Invalid Bluetooth connect response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][MAC(6B)][ConnectionState(1B)]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS && status !== RESPONSE_CODES.IN_PROGRESS) {
      this.onError(`Bluetooth connect failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    const mac = this.formatMAC(body.slice(offset, offset + 6));
    offset += 6;

    const connectionState = body[offset];

    const stateMap = {
      0x00: 'disconnected',
      0x01: 'connecting',
      0x02: 'connected',
      0x03: 'disconnecting',
      0x04: 'error',
    };

    const state = stateMap[connectionState] || `unknown_0x${connectionState.toString(16)}`;

    if (connectionState === 0x02) {
      this.connectedDevices.set(mac, { connectedAt: Date.now() });
    } else if (connectionState === 0x00) {
      this.connectedDevices.delete(mac);
    }

    this.onConnectionChanged({ mac, state });

    return {
      status,
      mac: mac,
      state: state,
      connected: connectionState === 0x02,
      inProgress: status === RESPONSE_CODES.IN_PROGRESS,
      timestamp: Date.now(),
    };
  }

  /**
   * Handle DISCONNECT_BLUETOOTH command response
   * Confirms Bluetooth device disconnection
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Disconnection result
   */
  handleDisconnectBluetooth(message) {
    if (!message || !message.body) {
      throw new Error('Invalid Bluetooth disconnect response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][MAC(6B)]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Bluetooth disconnect failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    const mac = this.formatMAC(body.slice(offset, offset + 6));

    this.connectedDevices.delete(mac);
    this.onConnectionChanged({ mac, state: 'disconnected' });

    return {
      status,
      mac: mac,
      success: true,
      message: 'Device disconnected successfully',
      timestamp: Date.now(),
    };
  }

  /**
   * Handle GET_BLUETOOTH_STATUS command response
   * Retrieves current Bluetooth adapter status and connectivity information
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Bluetooth status information
   */
  handleGetBluetoothStatus(message) {
    if (!message || !message.body) {
      throw new Error('Invalid Bluetooth status response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][AdapterState(1B)][ConnectedCount(1B)][PairedCount(1B)][Scanning(1B)]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Bluetooth status query failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    const adapterState = body[offset++];
    const connectedCount = body[offset++];
    const pairedCount = body[offset++];
    const scanning = body[offset++];

    const stateMap = {
      0x00: 'off',
      0x01: 'on',
      0x02: 'error',
      0x03: 'initializing',
    };

    return {
      status,
      adapter: stateMap[adapterState] || `unknown_0x${adapterState.toString(16)}`,
      enabled: adapterState === 0x01,
      connectedDevices: connectedCount,
      pairedDevices: pairedCount,
      scanning: scanning === 0x01,
      timestamp: Date.now(),
    };
  }

  /**
   * Handle LIST_PAIRED_DEVICES command response
   * Retrieves list of all paired Bluetooth devices
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Paired devices list
   */
  handleListPairedDevices(message) {
    if (!message || !message.body) {
      throw new Error('Invalid paired devices response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][DeviceCount(1B)][(MAC(6B)][Name(32B)][Type(1B)][Connected(1B))...]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`List paired devices failed with status: 0x${status.toString(16)}`);
      return { status, error: true, devices: [] };
    }

    const deviceCount = body[offset++];
    const devices = [];

    for (let i = 0; i < deviceCount; i++) {
      // MAC address (6 bytes)
      const mac = this.formatMAC(body.slice(offset, offset + 6));
      offset += 6;

      // Device name (null-terminated, 32 bytes)
      const name = this.readString(body, offset, 32);
      offset += 32;

      // Device type (1 byte)
      const type = body[offset++];

      // Connection status (1 byte)
      const connected = body[offset++];

      const typeMap = {
        0x00: 'classic',
        0x01: 'ble',
        0x02: 'unknown',
      };

      devices.push({
        mac: mac,
        name: name || `Unknown-${mac.substr(-5)}`,
        type: typeMap[type] || `unknown_0x${type.toString(16)}`,
        connected: connected === 0x01,
        timestamp: Date.now(),
      });
    }

    return {
      status,
      count: deviceCount,
      devices: devices,
      connectedCount: devices.filter(d => d.connected).length,
      timestamp: Date.now(),
    };
  }

  /**
   * Handle PAIR_DEVICE command response
   * Confirms Bluetooth device pairing was successful
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Pairing result
   */
  handlePairDevice(message) {
    if (!message || !message.body) {
      throw new Error('Invalid pair device response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][MAC(6B)]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Pair device failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    const mac = this.formatMAC(body.slice(offset, offset + 6));

    return {
      status,
      mac: mac,
      success: true,
      message: 'Device paired successfully',
      timestamp: Date.now(),
    };
  }

  /**
   * Handle UNPAIR_DEVICE command response
   * Confirms Bluetooth device unpairing was successful
   * 
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Unpairing result
   */
  handleUnpairDevice(message) {
    if (!message || !message.body) {
      throw new Error('Invalid unpair device response: missing message body');
    }

    const body = message.body;
    let offset = 0;

    // Response format:
    // [Status(1B)][MAC(6B)]
    const status = body[offset++];

    if (status !== RESPONSE_CODES.SUCCESS) {
      this.onError(`Unpair device failed with status: 0x${status.toString(16)}`);
      return { status, error: true };
    }

    const mac = this.formatMAC(body.slice(offset, offset + 6));

    this.connectedDevices.delete(mac);

    return {
      status,
      mac: mac,
      success: true,
      message: 'Device unpaired successfully',
      timestamp: Date.now(),
    };
  }

  /**
   * Format MAC address bytes to readable string
   * @private
   * @param {Uint8Array|Array} bytes - 6 bytes of MAC address
   * @returns {string} Formatted MAC address (e.g., "AA:BB:CC:DD:EE:FF")
   */
  formatMAC(bytes) {
    return Array.from(bytes)
      .map(b => b.toString(16).padStart(2, '0').toUpperCase())
      .join(':');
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
   * Read signed byte value
   * @private
   * @param {number} byte - Byte value
   * @returns {number} Signed integer (-128 to 127)
   */
  readSignedByte(byte) {
    return byte > 127 ? byte - 256 : byte;
  }

  /**
   * Convert RSSI (signal strength) to percentage
   * @private
   * @param {number} rssi - RSSI value in dBm (typically -100 to -20)
   * @returns {number} Signal strength percentage (0-100)
   */
  rssiToPercentage(rssi) {
    // RSSI ranges from -100 dBm (poor) to -20 dBm (excellent)
    // Convert to 0-100 percentage
    if (rssi >= -20) return 100;
    if (rssi <= -100) return 0;
    return Math.round(((rssi + 100) / 80) * 100);
  }
}

module.exports = BluetoothHandlers;
