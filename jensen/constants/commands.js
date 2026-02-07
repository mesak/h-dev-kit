/**
 * Jensen Device Command Definitions and Constants
 * 
 * This module contains all device command IDs and their corresponding names
 * for the Jensen device communication protocol.
 * 
 * @module constants/commands
 */

// Device Command IDs
// These are the core command identifiers used for all device operations

/**
 * Command ID enumeration for Jensen device operations
 * @enum {number}
 */
const COMMANDS = {
  // Device Information Commands
  QUERY_DEVICE_INFO: 0x01,
  GET_DEVICE_STATUS: 0x02,
  GET_DEVICE_TIME: 0x03,
  SET_DEVICE_TIME: 0x04,
  GET_DEVICE_BATTERY: 0x05,
  GET_DEVICE_STORAGE: 0x06,
  
  // File Transfer Commands
  TRANSFER_FILE: 0x10,
  LIST_FILES: 0x11,
  DELETE_FILE: 0x12,
  GET_FILE_INFO: 0x13,
  UPLOAD_FILE: 0x14,
  DOWNLOAD_FILE: 0x15,
  CREATE_DIRECTORY: 0x16,
  DELETE_DIRECTORY: 0x17,
  
  // Bluetooth Commands
  SCAN_BLUETOOTH: 0x20,
  CONNECT_BLUETOOTH: 0x21,
  DISCONNECT_BLUETOOTH: 0x22,
  GET_BLUETOOTH_STATUS: 0x23,
  LIST_PAIRED_DEVICES: 0x24,
  PAIR_DEVICE: 0x25,
  UNPAIR_DEVICE: 0x26,
  
  // Settings Commands
  GET_SETTINGS: 0x30,
  SET_SETTINGS: 0x31,
  RESET_SETTINGS: 0x32,
  GET_DEVICE_NAME: 0x33,
  SET_DEVICE_NAME: 0x34,
  
  // Realtime Monitoring Commands
  START_MONITORING: 0x40,
  STOP_MONITORING: 0x41,
  GET_SENSOR_DATA: 0x42,
  STREAM_DATA: 0x43,
  
  // Control Commands
  REBOOT_DEVICE: 0x50,
  FACTORY_RESET: 0x51,
  ENTER_BOOTLOADER: 0x52,
  FIRMWARE_UPDATE: 0x53,
  
  // Connection Management
  ESTABLISH_CONNECTION: 0x60,
  CLOSE_CONNECTION: 0x61,
  KEEP_ALIVE: 0x62,
  HANDSHAKE: 0x63,
};

/**
 * Reverse mapping of command IDs to human-readable names
 * @type {Object<number, string>}
 */
const COMMAND_NAMES = {
  0x01: 'QUERY_DEVICE_INFO',
  0x02: 'GET_DEVICE_STATUS',
  0x03: 'GET_DEVICE_TIME',
  0x04: 'SET_DEVICE_TIME',
  0x05: 'GET_DEVICE_BATTERY',
  0x06: 'GET_DEVICE_STORAGE',
  0x10: 'TRANSFER_FILE',
  0x11: 'LIST_FILES',
  0x12: 'DELETE_FILE',
  0x13: 'GET_FILE_INFO',
  0x14: 'UPLOAD_FILE',
  0x15: 'DOWNLOAD_FILE',
  0x16: 'CREATE_DIRECTORY',
  0x17: 'DELETE_DIRECTORY',
  0x20: 'SCAN_BLUETOOTH',
  0x21: 'CONNECT_BLUETOOTH',
  0x22: 'DISCONNECT_BLUETOOTH',
  0x23: 'GET_BLUETOOTH_STATUS',
  0x24: 'LIST_PAIRED_DEVICES',
  0x25: 'PAIR_DEVICE',
  0x26: 'UNPAIR_DEVICE',
  0x30: 'GET_SETTINGS',
  0x31: 'SET_SETTINGS',
  0x32: 'RESET_SETTINGS',
  0x33: 'GET_DEVICE_NAME',
  0x34: 'SET_DEVICE_NAME',
  0x40: 'START_MONITORING',
  0x41: 'STOP_MONITORING',
  0x42: 'GET_SENSOR_DATA',
  0x43: 'STREAM_DATA',
  0x50: 'REBOOT_DEVICE',
  0x51: 'FACTORY_RESET',
  0x52: 'ENTER_BOOTLOADER',
  0x53: 'FIRMWARE_UPDATE',
  0x60: 'ESTABLISH_CONNECTION',
  0x61: 'CLOSE_CONNECTION',
  0x62: 'KEEP_ALIVE',
  0x63: 'HANDSHAKE',
};

/**
 * Command categories for organizing commands by function
 * @enum {string}
 */
const COMMAND_CATEGORIES = {
  DEVICE_INFO: 'device_info',
  FILE_OPERATIONS: 'file_operations',
  BLUETOOTH: 'bluetooth',
  SETTINGS: 'settings',
  MONITORING: 'monitoring',
  CONTROL: 'control',
  CONNECTION: 'connection',
};

/**
 * Command category mapping
 * Maps each command ID to its category
 * @type {Object<number, string>}
 */
const COMMAND_CATEGORY_MAP = {
  0x01: COMMAND_CATEGORIES.DEVICE_INFO,
  0x02: COMMAND_CATEGORIES.DEVICE_INFO,
  0x03: COMMAND_CATEGORIES.DEVICE_INFO,
  0x04: COMMAND_CATEGORIES.DEVICE_INFO,
  0x05: COMMAND_CATEGORIES.DEVICE_INFO,
  0x06: COMMAND_CATEGORIES.DEVICE_INFO,
  0x10: COMMAND_CATEGORIES.FILE_OPERATIONS,
  0x11: COMMAND_CATEGORIES.FILE_OPERATIONS,
  0x12: COMMAND_CATEGORIES.FILE_OPERATIONS,
  0x13: COMMAND_CATEGORIES.FILE_OPERATIONS,
  0x14: COMMAND_CATEGORIES.FILE_OPERATIONS,
  0x15: COMMAND_CATEGORIES.FILE_OPERATIONS,
  0x16: COMMAND_CATEGORIES.FILE_OPERATIONS,
  0x17: COMMAND_CATEGORIES.FILE_OPERATIONS,
  0x20: COMMAND_CATEGORIES.BLUETOOTH,
  0x21: COMMAND_CATEGORIES.BLUETOOTH,
  0x22: COMMAND_CATEGORIES.BLUETOOTH,
  0x23: COMMAND_CATEGORIES.BLUETOOTH,
  0x24: COMMAND_CATEGORIES.BLUETOOTH,
  0x25: COMMAND_CATEGORIES.BLUETOOTH,
  0x26: COMMAND_CATEGORIES.BLUETOOTH,
  0x30: COMMAND_CATEGORIES.SETTINGS,
  0x31: COMMAND_CATEGORIES.SETTINGS,
  0x32: COMMAND_CATEGORIES.SETTINGS,
  0x33: COMMAND_CATEGORIES.SETTINGS,
  0x34: COMMAND_CATEGORIES.SETTINGS,
  0x40: COMMAND_CATEGORIES.MONITORING,
  0x41: COMMAND_CATEGORIES.MONITORING,
  0x42: COMMAND_CATEGORIES.MONITORING,
  0x43: COMMAND_CATEGORIES.MONITORING,
  0x50: COMMAND_CATEGORIES.CONTROL,
  0x51: COMMAND_CATEGORIES.CONTROL,
  0x52: COMMAND_CATEGORIES.CONTROL,
  0x53: COMMAND_CATEGORIES.CONTROL,
  0x60: COMMAND_CATEGORIES.CONNECTION,
  0x61: COMMAND_CATEGORIES.CONNECTION,
  0x62: COMMAND_CATEGORIES.CONNECTION,
  0x63: COMMAND_CATEGORIES.CONNECTION,
};

/**
 * Get the human-readable name for a command ID
 * @param {number} commandId - The command ID
 * @returns {string} The command name, or 'UNKNOWN' if not found
 */
function getCommandName(commandId) {
  return COMMAND_NAMES[commandId] || 'UNKNOWN';
}

/**
 * Get the category for a command ID
 * @param {number} commandId - The command ID
 * @returns {string} The command category, or 'unknown' if not found
 */
function getCommandCategory(commandId) {
  return COMMAND_CATEGORY_MAP[commandId] || 'unknown';
}

/**
 * Check if a given value is a valid command ID
 * @param {number} commandId - The value to check
 * @returns {boolean} True if the value is a valid command ID
 */
function isValidCommand(commandId) {
  return commandId in COMMAND_NAMES;
}

/**
 * Get all commands in a specific category
 * @param {string} category - The category to filter by
 * @returns {Array<number>} Array of command IDs in the specified category
 */
function getCommandsByCategory(category) {
  return Object.entries(COMMAND_CATEGORY_MAP)
    .filter(([, cat]) => cat === category)
    .map(([cmdId]) => parseInt(cmdId, 10));
}

// Export all constants and utilities
module.exports = {
  COMMANDS,
  COMMAND_NAMES,
  COMMAND_CATEGORIES,
  COMMAND_CATEGORY_MAP,
  getCommandName,
  getCommandCategory,
  isValidCommand,
  getCommandsByCategory,
};
