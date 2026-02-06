/**
 * HiDock Connector
 * 
 * A JavaScript library for connecting to HiDock recording devices via WebUSB.
 * 
 * @module hidock-connector
 * @version 1.0.0
 * 
 * @example
 * // Quick start
 * import { DeviceManager } from 'hidock-connector';
 * 
 * const manager = new DeviceManager();
 * const device = await manager.requestDevice();
 * const files = await device.getFileList();
 * 
 * for (const file of files) {
 *   console.log(`${file.name} - ${file.size} bytes`);
 * }
 */

// ==================== Constants ====================
export {
    VENDOR_IDS,
    PRODUCT_IDS,
    USB_FILTERS,
    isSupportedDevice
} from './constants/devices.js';

export {
    PROTOCOL
} from './constants/protocol.js';

export {
    COMMANDS,
    getCommandName
} from './constants/commands.js';

// ==================== Protocol Classes ====================
export {
    Message,
    Command,
    PacketCodec
} from './protocol/index.js';

// ==================== Core Classes ====================
export {
    HiDockDevice,
    DeviceManager,
    deviceManager
} from './core/index.js';

// ==================== Parsers ====================
export {
    FileListParser
} from './parsers/index.js';

// ==================== Utilities ====================
export {
    Logger,
    LogLevel,
    defaultLogger
} from './utils/index.js';

// ==================== Convenience Functions ====================

/**
 * Quick connect to a HiDock device (opens USB picker)
 * @returns {Promise<import('./core/HiDockDevice.js').HiDockDevice>}
 */
export async function connect() {
    const { deviceManager } = await import('./core/index.js');
    return deviceManager.requestDevice();
}

/**
 * Try to auto-connect to any previously paired devices
 * @returns {Promise<import('./core/HiDockDevice.js').HiDockDevice[]>}
 */
export async function autoConnect() {
    const { deviceManager } = await import('./core/index.js');
    return deviceManager.connectPairedDevices();
}
