/**
 * Jensen Device Status Codes and Messages
 * 
 * This module contains all status codes, error codes, and corresponding
 * messages for the Jensen device communication protocol.
 * 
 * @module constants/statuses
 */

/**
 * Connection status codes
 * @enum {number}
 */
const CONNECTION_STATUS = {
  DISCONNECTED: 0x00,
  CONNECTING: 0x01,
  CONNECTED: 0x02,
  RECONNECTING: 0x03,
  CONNECTION_FAILED: 0x04,
  CONNECTION_LOST: 0x05,
};

/**
 * Device status codes
 * @enum {number}
 */
const DEVICE_STATUS = {
  UNKNOWN: 0x00,
  IDLE: 0x01,
  BUSY: 0x02,
  PROCESSING: 0x03,
  SLEEPING: 0x04,
  CHARGING: 0x05,
  ERROR: 0x06,
  FIRMWARE_UPDATE: 0x07,
};

/**
 * Response status codes
 * @enum {number}
 */
const RESPONSE_STATUS = {
  SUCCESS: 0x00,
  ERROR: 0x01,
  TIMEOUT: 0x02,
  INVALID_COMMAND: 0x03,
  INVALID_PARAMETER: 0x04,
  NOT_SUPPORTED: 0x05,
  DEVICE_BUSY: 0x06,
  AUTHENTICATION_FAILED: 0x07,
  PERMISSION_DENIED: 0x08,
  FILE_NOT_FOUND: 0x09,
  FILE_EXISTS: 0x0A,
  INSUFFICIENT_SPACE: 0x0B,
  CORRUPTED_DATA: 0x0C,
  OPERATION_CANCELLED: 0x0D,
};

/**
 * Battery status codes
 * @enum {number}
 */
const BATTERY_STATUS = {
  CRITICAL: 0x00,    // < 10%
  LOW: 0x01,         // 10-25%
  MEDIUM: 0x02,      // 25-50%
  HIGH: 0x03,        // 50-75%
  FULL: 0x04,        // 75-100%
  CHARGING: 0x05,
  CHARGING_COMPLETE: 0x06,
  ERROR: 0x07,
};

/**
 * Bluetooth status codes
 * @enum {number}
 */
const BLUETOOTH_STATUS = {
  DISABLED: 0x00,
  ENABLED: 0x01,
  SCANNING: 0x02,
  CONNECTING: 0x03,
  CONNECTED: 0x04,
  DISCONNECTING: 0x05,
  CONNECTION_ERROR: 0x06,
  ALREADY_PAIRED: 0x07,
};

/**
 * File operation status codes
 * @enum {number}
 */
const FILE_STATUS = {
  PENDING: 0x00,
  IN_PROGRESS: 0x01,
  COMPLETED: 0x02,
  PAUSED: 0x03,
  CANCELLED: 0x04,
  FAILED: 0x05,
  VERIFYING: 0x06,
};

/**
 * Monitoring status codes
 * @enum {number}
 */
const MONITORING_STATUS = {
  STOPPED: 0x00,
  STARTING: 0x01,
  RUNNING: 0x02,
  PAUSED: 0x03,
  STOPPING: 0x04,
  ERROR: 0x05,
};

/**
 * Human-readable messages for connection statuses
 * @type {Object<number, string>}
 */
const CONNECTION_MESSAGES = {
  0x00: 'Device disconnected',
  0x01: 'Connecting to device...',
  0x02: 'Device connected',
  0x03: 'Reconnecting to device...',
  0x04: 'Connection failed',
  0x05: 'Connection lost',
};

/**
 * Human-readable messages for device statuses
 * @type {Object<number, string>}
 */
const DEVICE_MESSAGES = {
  0x00: 'Device status unknown',
  0x01: 'Device is idle',
  0x02: 'Device is busy',
  0x03: 'Device is processing',
  0x04: 'Device is sleeping',
  0x05: 'Device is charging',
  0x06: 'Device error',
  0x07: 'Device firmware update in progress',
};

/**
 * Human-readable messages for response statuses
 * @type {Object<number, string>}
 */
const RESPONSE_MESSAGES = {
  0x00: 'Operation successful',
  0x01: 'Operation failed',
  0x02: 'Operation timeout',
  0x03: 'Invalid command',
  0x04: 'Invalid parameter',
  0x05: 'Command not supported',
  0x06: 'Device is busy',
  0x07: 'Authentication failed',
  0x08: 'Permission denied',
  0x09: 'File not found',
  0x0A: 'File already exists',
  0x0B: 'Insufficient storage space',
  0x0C: 'Data corrupted',
  0x0D: 'Operation cancelled by user',
};

/**
 * Human-readable messages for battery statuses
 * @type {Object<number, string>}
 */
const BATTERY_MESSAGES = {
  0x00: 'Battery critical (< 10%)',
  0x01: 'Battery low (10-25%)',
  0x02: 'Battery medium (25-50%)',
  0x03: 'Battery high (50-75%)',
  0x04: 'Battery full (75-100%)',
  0x05: 'Battery charging',
  0x06: 'Charging complete',
  0x07: 'Battery error',
};

/**
 * Human-readable messages for Bluetooth statuses
 * @type {Object<number, string>}
 */
const BLUETOOTH_MESSAGES = {
  0x00: 'Bluetooth disabled',
  0x01: 'Bluetooth enabled',
  0x02: 'Scanning for devices...',
  0x03: 'Connecting to device...',
  0x04: 'Bluetooth device connected',
  0x05: 'Disconnecting from device...',
  0x06: 'Bluetooth connection error',
  0x07: 'Device already paired',
};

/**
 * Human-readable messages for file operation statuses
 * @type {Object<number, string>}
 */
const FILE_MESSAGES = {
  0x00: 'File operation pending',
  0x01: 'File operation in progress',
  0x02: 'File operation completed',
  0x03: 'File operation paused',
  0x04: 'File operation cancelled',
  0x05: 'File operation failed',
  0x06: 'Verifying file integrity',
};

/**
 * Human-readable messages for monitoring statuses
 * @type {Object<number, string>}
 */
const MONITORING_MESSAGES = {
  0x00: 'Monitoring stopped',
  0x01: 'Monitoring starting...',
  0x02: 'Monitoring active',
  0x03: 'Monitoring paused',
  0x04: 'Monitoring stopping...',
  0x05: 'Monitoring error',
};

/**
 * Status severity levels for categorizing statuses
 * @enum {string}
 */
const STATUS_SEVERITY = {
  INFO: 'info',
  SUCCESS: 'success',
  WARNING: 'warning',
  ERROR: 'error',
  CRITICAL: 'critical',
};

/**
 * Map response status codes to severity levels
 * @type {Object<number, string>}
 */
const RESPONSE_SEVERITY = {
  0x00: STATUS_SEVERITY.SUCCESS,
  0x01: STATUS_SEVERITY.ERROR,
  0x02: STATUS_SEVERITY.WARNING,
  0x03: STATUS_SEVERITY.ERROR,
  0x04: STATUS_SEVERITY.ERROR,
  0x05: STATUS_SEVERITY.WARNING,
  0x06: STATUS_SEVERITY.WARNING,
  0x07: STATUS_SEVERITY.ERROR,
  0x08: STATUS_SEVERITY.ERROR,
  0x09: STATUS_SEVERITY.ERROR,
  0x0A: STATUS_SEVERITY.WARNING,
  0x0B: STATUS_SEVERITY.ERROR,
  0x0C: STATUS_SEVERITY.CRITICAL,
  0x0D: STATUS_SEVERITY.INFO,
};

/**
 * Get human-readable message for a response status code
 * @param {number} statusCode - The response status code
 * @returns {string} The corresponding message
 */
function getResponseMessage(statusCode) {
  return RESPONSE_MESSAGES[statusCode] || 'Unknown status';
}

/**
 * Get human-readable message for a device status code
 * @param {number} statusCode - The device status code
 * @returns {string} The corresponding message
 */
function getDeviceMessage(statusCode) {
  return DEVICE_MESSAGES[statusCode] || 'Unknown device status';
}

/**
 * Get human-readable message for a connection status code
 * @param {number} statusCode - The connection status code
 * @returns {string} The corresponding message
 */
function getConnectionMessage(statusCode) {
  return CONNECTION_MESSAGES[statusCode] || 'Unknown connection status';
}

/**
 * Get human-readable message for a battery status code
 * @param {number} statusCode - The battery status code
 * @returns {string} The corresponding message
 */
function getBatteryMessage(statusCode) {
  return BATTERY_MESSAGES[statusCode] || 'Unknown battery status';
}

/**
 * Get severity level for a response status code
 * @param {number} statusCode - The response status code
 * @returns {string} The severity level
 */
function getStatusSeverity(statusCode) {
  return RESPONSE_SEVERITY[statusCode] || STATUS_SEVERITY.WARNING;
}

/**
 * Check if a status code indicates success
 * @param {number} statusCode - The response status code
 * @returns {boolean} True if the operation was successful
 */
function isSuccess(statusCode) {
  return statusCode === RESPONSE_STATUS.SUCCESS;
}

/**
 * Check if a status code indicates an error
 * @param {number} statusCode - The response status code
 * @returns {boolean} True if the status indicates an error
 */
function isError(statusCode) {
  return statusCode !== RESPONSE_STATUS.SUCCESS;
}

/**
 * Get all status codes for a specific category
 * @param {string} category - One of 'connection', 'device', 'response', 'battery', 'bluetooth', 'file', 'monitoring'
 * @returns {Object} Object containing status codes and their messages
 */
function getStatusByCategory(category) {
  switch (category.toLowerCase()) {
    case 'connection':
      return { statuses: CONNECTION_STATUS, messages: CONNECTION_MESSAGES };
    case 'device':
      return { statuses: DEVICE_STATUS, messages: DEVICE_MESSAGES };
    case 'response':
      return { statuses: RESPONSE_STATUS, messages: RESPONSE_MESSAGES };
    case 'battery':
      return { statuses: BATTERY_STATUS, messages: BATTERY_MESSAGES };
    case 'bluetooth':
      return { statuses: BLUETOOTH_STATUS, messages: BLUETOOTH_MESSAGES };
    case 'file':
      return { statuses: FILE_STATUS, messages: FILE_MESSAGES };
    case 'monitoring':
      return { statuses: MONITORING_STATUS, messages: MONITORING_MESSAGES };
    default:
      return null;
  }
}

// Export all status codes and utilities
module.exports = {
  CONNECTION_STATUS,
  DEVICE_STATUS,
  RESPONSE_STATUS,
  BATTERY_STATUS,
  BLUETOOTH_STATUS,
  FILE_STATUS,
  MONITORING_STATUS,
  STATUS_SEVERITY,
  CONNECTION_MESSAGES,
  DEVICE_MESSAGES,
  RESPONSE_MESSAGES,
  BATTERY_MESSAGES,
  BLUETOOTH_MESSAGES,
  FILE_MESSAGES,
  MONITORING_MESSAGES,
  RESPONSE_SEVERITY,
  getResponseMessage,
  getDeviceMessage,
  getConnectionMessage,
  getBatteryMessage,
  getStatusSeverity,
  isSuccess,
  isError,
  getStatusByCategory,
};
