/**
 * HiDock Device Status Codes
 *
 * Based on Jensen protocol specification.
 *
 * @module constants/statuses
 */

/** @enum {number} */
export const CONNECTION_STATUS = {
  DISCONNECTED:      0x00,
  CONNECTING:        0x01,
  CONNECTED:         0x02,
  RECONNECTING:      0x03,
  CONNECTION_FAILED: 0x04,
  CONNECTION_LOST:   0x05,
};

/** @enum {number} */
export const DEVICE_STATUS = {
  UNKNOWN:         0x00,
  IDLE:            0x01,
  BUSY:            0x02,
  PROCESSING:      0x03,
  SLEEPING:        0x04,
  CHARGING:        0x05,
  ERROR:           0x06,
  FIRMWARE_UPDATE: 0x07,
};

/**
 * Response status codes — used as the first byte of response bodies.
 * @enum {number}
 */
export const RESPONSE_CODES = {
  SUCCESS:              0x00,
  ERROR:                0x01,
  TIMEOUT:              0x02,
  INVALID_COMMAND:      0x03,
  INVALID_PARAMETER:    0x04,
  NOT_SUPPORTED:        0x05,
  DEVICE_BUSY:          0x06,
  AUTH_FAILED:          0x07,
  PERMISSION_DENIED:    0x08,
  FILE_NOT_FOUND:       0x09,
  FILE_EXISTS:          0x0A,
  INSUFFICIENT_SPACE:   0x0B,
  CORRUPTED_DATA:       0x0C,
  OPERATION_CANCELLED:  0x0D,
  IN_PROGRESS:          0x0E,
};

/** @enum {number} */
export const BATTERY_STATUS = {
  CRITICAL:          0x00,
  LOW:               0x01,
  MEDIUM:            0x02,
  HIGH:              0x03,
  FULL:              0x04,
  CHARGING:          0x05,
  CHARGING_COMPLETE: 0x06,
  ERROR:             0x07,
};

/** @enum {number} */
export const BLUETOOTH_STATUS = {
  DISABLED:         0x00,
  ENABLED:          0x01,
  SCANNING:         0x02,
  CONNECTING:       0x03,
  CONNECTED:        0x04,
  DISCONNECTING:    0x05,
  CONNECTION_ERROR: 0x06,
  ALREADY_PAIRED:   0x07,
};

/** @enum {number} */
export const FILE_STATUS = {
  PENDING:     0x00,
  IN_PROGRESS: 0x01,
  COMPLETED:   0x02,
  PAUSED:      0x03,
  CANCELLED:   0x04,
  FAILED:      0x05,
  VERIFYING:   0x06,
};

/** @enum {string} */
export const STATUS_SEVERITY = {
  INFO:     'info',
  SUCCESS:  'success',
  WARNING:  'warning',
  ERROR:    'error',
  CRITICAL: 'critical',
};

/** Human-readable response messages */
export const RESPONSE_MESSAGES = {
  [RESPONSE_CODES.SUCCESS]:            'Operation successful',
  [RESPONSE_CODES.ERROR]:              'Operation failed',
  [RESPONSE_CODES.TIMEOUT]:            'Operation timeout',
  [RESPONSE_CODES.INVALID_COMMAND]:    'Invalid command',
  [RESPONSE_CODES.INVALID_PARAMETER]:  'Invalid parameter',
  [RESPONSE_CODES.NOT_SUPPORTED]:      'Command not supported',
  [RESPONSE_CODES.DEVICE_BUSY]:        'Device is busy',
  [RESPONSE_CODES.AUTH_FAILED]:        'Authentication failed',
  [RESPONSE_CODES.PERMISSION_DENIED]:  'Permission denied',
  [RESPONSE_CODES.FILE_NOT_FOUND]:     'File not found',
  [RESPONSE_CODES.FILE_EXISTS]:        'File already exists',
  [RESPONSE_CODES.INSUFFICIENT_SPACE]: 'Insufficient storage space',
  [RESPONSE_CODES.CORRUPTED_DATA]:     'Data corrupted',
  [RESPONSE_CODES.OPERATION_CANCELLED]:'Operation cancelled',
  [RESPONSE_CODES.IN_PROGRESS]:        'Operation in progress',
};

/**
 * Get human-readable message for a response status code
 * @param {number} code
 * @returns {string}
 */
export function getResponseMessage(code) {
  return RESPONSE_MESSAGES[code] || 'Unknown status';
}

/**
 * Check if status code indicates success
 * @param {number} code
 * @returns {boolean}
 */
export function isSuccess(code) {
  return code === RESPONSE_CODES.SUCCESS;
}

/**
 * Check if status code indicates an error
 * @param {number} code
 * @returns {boolean}
 */
export function isError(code) {
  return code !== RESPONSE_CODES.SUCCESS && code !== RESPONSE_CODES.IN_PROGRESS;
}
