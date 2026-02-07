/**
 * @file index.js
 * @description Handler registry and coordination module
 * 
 * This module provides a centralized handler registry that manages all device-specific
 * handlers and coordinates command routing to appropriate handlers.
 */

const DeviceHandlers = require('./deviceHandlers');
const FileHandlers = require('./fileHandlers');
const BluetoothHandlers = require('./bluetoothHandlers');
const RealtimeHandlers = require('./realtimeHandlers');
const { COMMANDS, getCommandCategory } = require('../constants/commands');

/**
 * HandlerRegistry - Centralized command handler management
 * @class
 */
class HandlerRegistry {
  /**
   * Create a new HandlerRegistry instance
   * @param {Object} options - Registry configuration
   * @param {Function} options.sendCommand - Function to send command to device
   * @param {Function} options.onError - Error callback
   * @param {Function} options.onEvent - Event callback for monitoring events
   */
  constructor(options = {}) {
    this.options = options;
    this.handlers = {
      device: new DeviceHandlers(options),
      file: new FileHandlers(options),
      bluetooth: new BluetoothHandlers(options),
      realtime: new RealtimeHandlers(options),
    };
    this.commandHandlerMap = this.buildCommandMap();
    this.responseQueue = [];
    this.pendingRequests = new Map();
  }

  /**
   * Build a mapping of command IDs to their appropriate handlers
   * @private
   * @returns {Object} Command to handler mapping
   */
  buildCommandMap() {
    const map = {};

    // Map each handler's commands to the appropriate category
    Object.entries(this.handlers).forEach(([category, handler]) => {
      if (handler.hasHandler) {
        Object.values(COMMANDS).forEach(commandId => {
          if (handler.hasHandler(commandId)) {
            map[commandId] = category;
          }
        });
      }
    });

    return map;
  }

  /**
   * Route a command response to the appropriate handler
   * @param {number} commandId - The command ID
   * @param {ProtocolMessage} message - The response message
   * @returns {Object} Parsed response from the appropriate handler
   */
  handleResponse(commandId, message) {
    const category = this.commandHandlerMap[commandId];

    if (!category) {
      const error = `No handler registered for command: 0x${commandId.toString(16)}`;
      this.options.onError?.(error);
      return { error, status: 0xFF };
    }

    const handler = this.handlers[category];
    const handlerFn = handler.getHandler(commandId);

    if (!handlerFn) {
      const error = `Handler found but method missing for command: 0x${commandId.toString(16)}`;
      this.options.onError?.(error);
      return { error, status: 0xFF };
    }

    try {
      const response = handlerFn(message);
      this.processResponse(commandId, response);
      return response;
    } catch (error) {
      this.options.onError?.(`Handler error for command 0x${commandId.toString(16)}: ${error.message}`);
      return { error: error.message, status: 0xFF };
    }
  }

  /**
   * Process response and resolve pending requests
   * @private
   * @param {number} commandId - The command ID
   * @param {Object} response - The parsed response
   */
  processResponse(commandId, response) {
    // Check if there's a pending request for this command
    if (this.pendingRequests.has(commandId)) {
      const resolve = this.pendingRequests.get(commandId);
      this.pendingRequests.delete(commandId);
      resolve(response);
    }

    // Store in response queue for later retrieval
    this.responseQueue.push({
      commandId,
      response,
      timestamp: Date.now(),
    });

    // Keep queue size manageable (max 1000 entries)
    if (this.responseQueue.length > 1000) {
      this.responseQueue.shift();
    }
  }

  /**
   * Get the device handlers instance
   * @returns {DeviceHandlers} Device handlers
   */
  getDeviceHandlers() {
    return this.handlers.device;
  }

  /**
   * Get the file handlers instance
   * @returns {FileHandlers} File handlers
   */
  getFileHandlers() {
    return this.handlers.file;
  }

  /**
   * Get the Bluetooth handlers instance
   * @returns {BluetoothHandlers} Bluetooth handlers
   */
  getBluetoothHandlers() {
    return this.handlers.bluetooth;
  }

  /**
   * Get the realtime handlers instance
   * @returns {RealtimeHandlers} Realtime handlers
   */
  getRealtimeHandlers() {
    return this.handlers.realtime;
  }

  /**
   * Check if a handler is registered for a command
   * @param {number} commandId - The command ID
   * @returns {boolean} True if handler exists
   */
  hasHandler(commandId) {
    return commandId in this.commandHandlerMap;
  }

  /**
   * Get the category for a command
   * @param {number} commandId - The command ID
   * @returns {string} Handler category
   */
  getCommandCategory(commandId) {
    return this.commandHandlerMap[commandId] || 'unknown';
  }

  /**
   * Get all registered command IDs by category
   * @param {string} category - Handler category (device, file, bluetooth, realtime)
   * @returns {Array<number>} Array of command IDs in the category
   */
  getCommandsByCategory(category) {
    return Object.entries(this.commandHandlerMap)
      .filter(([, cat]) => cat === category)
      .map(([cmdId]) => parseInt(cmdId, 10));
  }

  /**
   * Register a pending request to be resolved when response arrives
   * @param {number} commandId - The command ID
   * @param {Function} resolve - Promise resolve function
   * @returns {Promise} Promise that resolves with the response
   */
  registerPendingRequest(commandId, resolve) {
    this.pendingRequests.set(commandId, resolve);
  }

  /**
   * Get response history
   * @param {number} limit - Maximum number of responses to return
   * @returns {Array} Recent responses from queue
   */
  getResponseHistory(limit = 10) {
    return this.responseQueue.slice(-limit);
  }

  /**
   * Clear response queue
   */
  clearResponseQueue() {
    this.responseQueue = [];
  }

  /**
   * Get handler statistics
   * @returns {Object} Statistics about handlers and commands
   */
  getStatistics() {
    return {
      device: {
        handlerCount: Object.keys(this.handlers.device.handlers).length,
        commands: this.getCommandsByCategory('device'),
      },
      file: {
        handlerCount: Object.keys(this.handlers.file.handlers).length,
        commands: this.getCommandsByCategory('file'),
      },
      bluetooth: {
        handlerCount: Object.keys(this.handlers.bluetooth.handlers).length,
        commands: this.getCommandsByCategory('bluetooth'),
      },
      realtime: {
        handlerCount: Object.keys(this.handlers.realtime.handlers).length,
        commands: this.getCommandsByCategory('realtime'),
      },
      totalHandlers: Object.keys(this.commandHandlerMap).length,
      responseQueueSize: this.responseQueue.length,
      pendingRequests: this.pendingRequests.size,
    };
  }
}

// Export handler classes and registry
module.exports = {
  HandlerRegistry,
  DeviceHandlers,
  FileHandlers,
  BluetoothHandlers,
  RealtimeHandlers,
};
