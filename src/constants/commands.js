/**
 * HiDock Device Command Definitions
 *
 * Extracted from jensen.0f31d61a.js (official Jensen SDK bundle).
 * Command IDs and their corresponding names for device communication.
 *
 * @module constants/commands
 */

/** @enum {number} */
export const COMMANDS = {
  // ══ Core Commands (from jensen.0f31d61a.js) ══════════
  INVALID:              0x00,
  QUERY_DEVICE_INFO:    0x01,   // 1 - get device info
  QUERY_DEVICE_TIME:    0x02,   // 2 - get device time
  SET_DEVICE_TIME:      0x03,   // 3 - set device time
  QUERY_FILE_LIST:      0x04,   // 4 - list files (with MD5 iteration)
  TRANSFER_FILE:        0x05,   // 5 - transfer file
  QUERY_FILE_COUNT:     0x06,   // 6 - get file count
  DELETE_FILE:          0x07,   // 7 - delete file
  REQUEST_FIRMWARE_UPGRADE: 0x08, // 8
  FIRMWARE_UPLOAD:      0x09,   // 9
  DEVICE_MSG_TEST:      0x0A,   // 10
  GET_SETTINGS:         0x0B,   // 11 - get settings
  SET_SETTINGS:         0x0C,   // 12 - set settings
  GET_FILE_BLOCK:       0x0D,   // 13 - get file block (download chunks)
  READ_CARD_INFO:       0x10,   // 16
  FORMAT_CARD:          0x11,   // 17
  GET_RECORDING_FILE:   0x12,   // 18
  RESTORE_FACTORY_SETTINGS: 0x13, // 19
  SCHEDULE_INFO:        0x14,   // 20
  TRANSFER_FILE_PARTIAL: 0x15,  // 21
  REQUEST_TONE_UPDATE:  0x16,   // 22
  TONE_UPDATE:          0x17,   // 23
  REQUEST_UAC_UPDATE:   0x18,   // 24
  UAC_UPDATE:           0x19,   // 25
  SEND_KEY_CODE:        0x1C,   // 28

  // ══ Realtime Commands ════════════════════════════════
  REALTIME_READ_SETTING: 0x20,  // 32
  REALTIME_CONTROL:     0x21,   // 33
  REALTIME_TRANSFER:    0x22,   // 34

  // ══ P1 Specific Commands (0x1000+) ═══════════════════
  BLUETOOTH_SCAN:       0x1001, // 4097
  BLUETOOTH_CMD:        0x1002, // 4098
  BLUETOOTH_STATUS:     0x1003, // 4099
  GET_BATTERY_STATUS:   0x1004, // 4100
  BT_SCAN:              0x1005, // 4101 - start/stop scan
  BT_DEV_LIST:          0x1006, // 4102 - get scan results
  BT_GET_PAIRED_DEV_LIST: 0x1007, // 4103
  BT_REMOVE_PAIRED_DEV: 0x1008, // 4104

  // ══ Testing / Maintenance (0xF000+) ══════════════════
  TEST_SN_WRITE:        0xF007, // 61447
  RECORD_TEST_START:    0xF008, // 61448
  RECORD_TEST_END:      0xF009, // 61449
  FACTORY_RESET:        0xF00B, // 61451
  ENTER_MASS_STORAGE:   0xF00F, // 61455
  WRITE_WEBUSB_TIMEOUT: 0xF010, // 61456
  READ_WEBUSB_TIMEOUT:  0xF011, // 61457

  // ══ Response Codes ═══════════════════════════════════
  RESPONSE_OK:          0x8000,
  RESPONSE_ERROR:       0x8001,
  RESPONSE_DATA:        0x8002,

  // ══ Aliases (backward compatibility) ═════════════════
  AUTH:                 0x01,   // alias → QUERY_DEVICE_INFO
  TIME_SYNC:            0x03,   // alias → SET_DEVICE_TIME
  GET_FILE_LIST:        0x04,   // alias → QUERY_FILE_LIST
  LIST_FILES:           0x04,   // alias → QUERY_FILE_LIST
  GET_STORAGE_INFO:     0x06,   // alias → QUERY_FILE_COUNT
  GET_DEVICE_STORAGE:   0x06,   // alias → QUERY_FILE_COUNT
  GET_DEVICE_STATUS:    0x0B,   // alias → GET_SETTINGS
  DOWNLOAD_FILE:        0x0D,   // alias → GET_FILE_BLOCK
  HEARTBEAT:            0x12,   // alias → GET_RECORDING_FILE
  GET_DEVICE_BATTERY:   0x1004, // alias → GET_BATTERY_STATUS (P1)
  SCAN_BLUETOOTH:       0x1001, // alias → BLUETOOTH_SCAN (P1)
};

/** Reverse mapping: command ID → name */
export const COMMAND_NAMES = Object.fromEntries(
  Object.entries(COMMANDS).map(([name, id]) => [id, name]),
);

/** @enum {string} */
export const COMMAND_CATEGORIES = {
  DEVICE_INFO:     'device_info',
  FILE_OPERATIONS: 'file_operations',
  BLUETOOTH:       'bluetooth',
  SETTINGS:        'settings',
  MONITORING:      'monitoring',
  CONTROL:         'control',
  CONNECTION:      'connection',
};

/** Command ID → category */
const COMMAND_CATEGORY_MAP = {};

// Core device commands (0x01-0x0F)
COMMAND_CATEGORY_MAP[0x01] = COMMAND_CATEGORIES.DEVICE_INFO;  // QUERY_DEVICE_INFO
COMMAND_CATEGORY_MAP[0x02] = COMMAND_CATEGORIES.DEVICE_INFO;  // QUERY_DEVICE_TIME
COMMAND_CATEGORY_MAP[0x03] = COMMAND_CATEGORIES.DEVICE_INFO;  // SET_DEVICE_TIME
COMMAND_CATEGORY_MAP[0x06] = COMMAND_CATEGORIES.DEVICE_INFO;  // QUERY_FILE_COUNT
COMMAND_CATEGORY_MAP[0x0B] = COMMAND_CATEGORIES.SETTINGS;     // GET_SETTINGS
COMMAND_CATEGORY_MAP[0x0C] = COMMAND_CATEGORIES.SETTINGS;     // SET_SETTINGS

// File operations
COMMAND_CATEGORY_MAP[0x04] = COMMAND_CATEGORIES.FILE_OPERATIONS; // QUERY_FILE_LIST
COMMAND_CATEGORY_MAP[0x05] = COMMAND_CATEGORIES.FILE_OPERATIONS; // TRANSFER_FILE
COMMAND_CATEGORY_MAP[0x07] = COMMAND_CATEGORIES.FILE_OPERATIONS; // DELETE_FILE
COMMAND_CATEGORY_MAP[0x0D] = COMMAND_CATEGORIES.FILE_OPERATIONS; // GET_FILE_BLOCK
COMMAND_CATEGORY_MAP[0x10] = COMMAND_CATEGORIES.FILE_OPERATIONS; // READ_CARD_INFO
COMMAND_CATEGORY_MAP[0x11] = COMMAND_CATEGORIES.FILE_OPERATIONS; // FORMAT_CARD
COMMAND_CATEGORY_MAP[0x12] = COMMAND_CATEGORIES.FILE_OPERATIONS; // GET_RECORDING_FILE

// Firmware / Control
COMMAND_CATEGORY_MAP[0x08] = COMMAND_CATEGORIES.CONTROL;  // REQUEST_FIRMWARE_UPGRADE
COMMAND_CATEGORY_MAP[0x09] = COMMAND_CATEGORIES.CONTROL;  // FIRMWARE_UPLOAD
COMMAND_CATEGORY_MAP[0x13] = COMMAND_CATEGORIES.CONTROL;  // RESTORE_FACTORY_SETTINGS
COMMAND_CATEGORY_MAP[0xF00B] = COMMAND_CATEGORIES.CONTROL; // FACTORY_RESET

// Realtime (0x20-0x22)
for (let id = 0x20; id <= 0x22; id++) COMMAND_CATEGORY_MAP[id] = COMMAND_CATEGORIES.MONITORING;

// P1 Bluetooth (0x1001-0x1008)
for (let id = 0x1001; id <= 0x1008; id++) COMMAND_CATEGORY_MAP[id] = COMMAND_CATEGORIES.BLUETOOTH;

// Response codes
COMMAND_CATEGORY_MAP[0x8000] = COMMAND_CATEGORIES.CONNECTION;
COMMAND_CATEGORY_MAP[0x8001] = COMMAND_CATEGORIES.CONNECTION;
COMMAND_CATEGORY_MAP[0x8002] = COMMAND_CATEGORIES.CONNECTION;
for (let id = 0x60; id <= 0x63; id++) COMMAND_CATEGORY_MAP[id] = COMMAND_CATEGORIES.CONNECTION;

/**
 * Get human-readable name for a command ID
 * @param {number} commandId
 * @returns {string}
 */
export function getCommandName(commandId) {
  return COMMAND_NAMES[commandId] || `UNKNOWN_0x${commandId.toString(16).padStart(4, '0')}`;
}

/**
 * Get category for a command ID
 * @param {number} commandId
 * @returns {string}
 */
export function getCommandCategory(commandId) {
  return COMMAND_CATEGORY_MAP[commandId] || 'unknown';
}

/**
 * Check if a value is a valid command ID
 * @param {number} commandId
 * @returns {boolean}
 */
export function isValidCommand(commandId) {
  return commandId in COMMAND_NAMES;
}

/**
 * Get all command IDs in a category
 * @param {string} category
 * @returns {number[]}
 */
export function getCommandsByCategory(category) {
  return Object.entries(COMMAND_CATEGORY_MAP)
    .filter(([, cat]) => cat === category)
    .map(([id]) => Number(id));
}
