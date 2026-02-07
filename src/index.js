/**
 * h-dev-kit — HiDock device SDK
 *
 * Architecture based on Jensen recorder protocol library.
 * Provides WebUSB transport, binary protocol codec, handler registry,
 * and high-level HiNotes API for device interaction.
 *
 * @module h-dev-kit
 */

// ── API (primary public surface) ──────────────────
export { HiNotes }       from './api/HiNotes.js';
export { Command }       from './api/Command.js';
export { Logger, LOG_LEVELS } from './api/Logger.js';

// ── Core ──────────────────────────────────────────
export { DeviceManager } from './core/DeviceManager.js';

// ── Constants ─────────────────────────────────────
export {
  COMMANDS,
  COMMAND_NAMES,
  COMMAND_CATEGORIES,
  getCommandName,
  getCommandCategory,
  isValidCommand,
  getCommandsByCategory,
} from './constants/commands.js';

export {
  RESPONSE_CODES,
  CONNECTION_STATUS,
  DEVICE_STATUS,
  BATTERY_STATUS,
  BLUETOOTH_STATUS,
  FILE_STATUS,
  STATUS_SEVERITY,
  RESPONSE_MESSAGES,
  getResponseMessage,
  isSuccess,
  isError,
} from './constants/statuses.js';

export {
  VENDOR_IDS,
  PRODUCT_IDS,
  USB_FILTERS,
  isSupportedDevice,
} from './constants/devices.js';

export { PROTOCOL } from './constants/protocol.js';

// ── Protocol ──────────────────────────────────────
export { ProtocolMessage } from './protocol/ProtocolMessage.js';
export { MessageBuffer }   from './protocol/MessageBuffer.js';

export {
  encodeByte,
  encodeU16BE,
  encodeU32BE,
  encodeString,
  encodeFrame,
  concatBuffers,
} from './protocol/encoder.js';

export {
  decodeByte,
  decodeU16BE,
  decodeU32BE,
  decodeString,
  readNullTerminatedString,
  decodeFrameHeader,
  parseFrame,
  findNextFrameHeader,
  hexDump,
} from './protocol/decoder.js';

// ── Transport ─────────────────────────────────────
export { WebUSBTransport } from './transport/WebUSBTransport.js';

// ── Handlers ──────────────────────────────────────
export { HandlerRegistry }  from './handlers/index.js';
export { DeviceHandlers }   from './handlers/DeviceHandlers.js';
export { FileHandlers }     from './handlers/FileHandlers.js';

// ── Parsers ───────────────────────────────────────
export { FileListParser } from './parsers/FileListParser.js';
