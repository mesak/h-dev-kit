/**
 * HandlerRegistry — centralized command handler management.
 *
 * Routes incoming device responses to the appropriate handler
 * based on command ID.
 *
 * Based on Jensen handlers/index.js HandlerRegistry, converted to ES modules.
 *
 * @module handlers
 */

import { DeviceHandlers } from './DeviceHandlers.js';
import { FileHandlers } from './FileHandlers.js';
import { COMMANDS } from '../constants/commands.js';

export class HandlerRegistry {
  /**
   * @param {Object} [options]
   * @param {Function} [options.sendCommand]
   * @param {Function} [options.onError]
   * @param {Function} [options.onEvent]
   */
  constructor(options = {}) {
    this.options = options;

    /** @type {{ device: DeviceHandlers, file: FileHandlers }} */
    this.handlers = {
      device: new DeviceHandlers(options),
      file:   new FileHandlers(options),
    };

    /** Command ID → handler category */
    this.commandHandlerMap = this._buildCommandMap();
  }

  /** @private Build a flat map: commandId → category name. */
  _buildCommandMap() {
    const map = {};
    for (const [category, handler] of Object.entries(this.handlers)) {
      if (typeof handler.hasHandler === 'function') {
        for (const cmdId of Object.values(COMMANDS)) {
          if (handler.hasHandler(cmdId)) {
            map[cmdId] = category;
          }
        }
      }
    }
    return map;
  }

  /**
   * Route a response message to its registered handler.
   * @param {number} commandId
   * @param {import('../protocol/ProtocolMessage.js').ProtocolMessage} message
   * @returns {Object} parsed response
   */
  handleResponse(commandId, message) {
    const category = this.commandHandlerMap[commandId];
    if (!category) {
      const err = `No handler for command 0x${commandId.toString(16)}`;
      this.options.onError?.(err);
      return { error: err, status: 0xFF };
    }

    const handler = this.handlers[category];
    const fn = handler.getHandler(commandId);
    if (!fn) {
      const err = `Handler missing for command 0x${commandId.toString(16)}`;
      this.options.onError?.(err);
      return { error: err, status: 0xFF };
    }

    try {
      return fn(message);
    } catch (error) {
      this.options.onError?.(`Handler error for 0x${commandId.toString(16)}: ${error.message}`);
      return { error: error.message, status: 0xFF };
    }
  }

  /** Check if a handler is registered for a command. */
  hasHandler(commandId) {
    return commandId in this.commandHandlerMap;
  }

  /** Get handler instances. */
  getDeviceHandlers() { return this.handlers.device; }
  getFileHandlers()   { return this.handlers.file; }
}

export { DeviceHandlers } from './DeviceHandlers.js';
export { FileHandlers } from './FileHandlers.js';
