/**
 * DeviceManager
 * 
 * Manages HiDock device connections and provides discovery functionality.
 * Handles USB device events and maintains a registry of connected devices.
 */

import { USB_FILTERS, isSupportedDevice } from '../constants/devices.js';
import { HiDockDevice } from './HiDockDevice.js';
import { Logger } from '../utils/Logger.js';

/**
 * @typedef {Object} DeviceManagerOptions
 * @property {Logger} [logger] - Custom logger
 * @property {boolean} [autoConnect=true] - Auto-connect on device attach
 */

export class DeviceManager {
    /**
     * Create a DeviceManager instance
     * @param {DeviceManagerOptions} [options={}]
     */
    constructor(options = {}) {
        /** @type {Map<USBDevice, HiDockDevice>} */
        this.devices = new Map();

        /** @type {Logger} */
        this.logger = options.logger || new Logger('DeviceManager');

        /** @type {boolean} */
        this.autoConnect = options.autoConnect ?? true;

        /** @type {Set<Function>} */
        this._connectListeners = new Set();
        this._disconnectListeners = new Set();

        // Bind USB events
        this._onConnect = this._handleConnect.bind(this);
        this._onDisconnect = this._handleDisconnect.bind(this);

        if (typeof navigator !== 'undefined' && navigator.usb) {
            navigator.usb.addEventListener('connect', this._onConnect);
            navigator.usb.addEventListener('disconnect', this._onDisconnect);
        }
    }

    // ==================== Device Discovery ====================

    /**
     * Request a device from user (opens browser USB picker)
     * @returns {Promise<HiDockDevice>}
     */
    async requestDevice() {
        if (!navigator.usb) {
            throw new Error('WebUSB not supported in this browser');
        }

        this.logger.info('Requesting device...');

        const usbDevice = await navigator.usb.requestDevice({
            filters: USB_FILTERS
        });

        return this._createAndConnect(usbDevice);
    }

    /**
     * Try to connect to any previously paired devices
     * @returns {Promise<HiDockDevice[]>} Array of connected devices
     */
    async connectPairedDevices() {
        if (!navigator.usb) {
            return [];
        }

        const pairedDevices = await navigator.usb.getDevices();
        const connectedDevices = [];

        for (const usbDevice of pairedDevices) {
            if (isSupportedDevice(usbDevice.vendorId, usbDevice.productId)) {
                try {
                    const device = await this._createAndConnect(usbDevice);
                    connectedDevices.push(device);
                } catch (error) {
                    this.logger.warn(`Failed to connect to ${usbDevice.productName}:`, error);
                }
            }
        }

        return connectedDevices;
    }

    /**
     * Get all currently connected devices
     * @returns {HiDockDevice[]}
     */
    getConnectedDevices() {
        return Array.from(this.devices.values()).filter(d => d.isConnected);
    }

    /**
     * Get a specific device by USB device reference
     * @param {USBDevice} usbDevice
     * @returns {HiDockDevice|undefined}
     */
    getDevice(usbDevice) {
        return this.devices.get(usbDevice);
    }

    // ==================== Event Handling ====================

    /**
     * Add listener for device connect events
     * @param {Function} callback - (device: HiDockDevice) => void
     */
    onConnect(callback) {
        this._connectListeners.add(callback);
    }

    /**
     * Add listener for device disconnect events
     * @param {Function} callback - (device: HiDockDevice) => void
     */
    onDisconnect(callback) {
        this._disconnectListeners.add(callback);
    }

    /**
     * Remove connect listener
     * @param {Function} callback
     */
    offConnect(callback) {
        this._connectListeners.delete(callback);
    }

    /**
     * Remove disconnect listener
     * @param {Function} callback
     */
    offDisconnect(callback) {
        this._disconnectListeners.delete(callback);
    }

    // ==================== Lifecycle ====================

    /**
     * Disconnect all devices and cleanup
     */
    async disconnectAll() {
        const disconnectPromises = [];

        for (const device of this.devices.values()) {
            disconnectPromises.push(device.disconnect());
        }

        await Promise.allSettled(disconnectPromises);
        this.devices.clear();
    }

    /**
     * Cleanup and remove event listeners
     */
    dispose() {
        if (typeof navigator !== 'undefined' && navigator.usb) {
            navigator.usb.removeEventListener('connect', this._onConnect);
            navigator.usb.removeEventListener('disconnect', this._onDisconnect);
        }

        this._connectListeners.clear();
        this._disconnectListeners.clear();
    }

    // ==================== Private Methods ====================

    /**
     * @private
     */
    async _createAndConnect(usbDevice) {
        this.logger.debug(`Connecting to ${usbDevice.productName} (opened: ${usbDevice.opened})...`);

        // Check if already connected
        if (this.devices.has(usbDevice)) {
            const device = this.devices.get(usbDevice);
            if (device.isConnected) {
                this.logger.debug('Returning cached connected device');
                return device;
            }
            // If exists but not connected (e.g. manually disconnected), remove stale instance
            this.logger.debug('Removing stale device from cache');
            this.devices.delete(usbDevice);
        }

        this.logger.debug('Creating new device instance');
        const device = new HiDockDevice(usbDevice, {
            logger: this.logger.child('Device')
        });

        await device.connect();
        this.devices.set(usbDevice, device);

        // Notify listeners
        for (const listener of this._connectListeners) {
            try {
                listener(device);
            } catch (e) {
                this.logger.error('Connect listener error:', e);
            }
        }

        return device;
    }

    /**
     * @private
     */
    async _handleConnect(event) {
        const usbDevice = event.device;

        if (!isSupportedDevice(usbDevice.vendorId, usbDevice.productId)) {
            return;
        }

        this.logger.info(`Device connected: ${usbDevice.productName}`);

        if (this.autoConnect) {
            try {
                await this._createAndConnect(usbDevice);
            } catch (error) {
                this.logger.error('Auto-connect failed:', error);
            }
        }
    }

    /**
     * @private
     */
    _handleDisconnect(event) {
        const usbDevice = event.device;
        const device = this.devices.get(usbDevice);

        if (device) {
            this.logger.info(`Device disconnected: ${usbDevice.productName}`);
            this.devices.delete(usbDevice);

            // Notify listeners
            for (const listener of this._disconnectListeners) {
                try {
                    listener(device);
                } catch (e) {
                    this.logger.error('Disconnect listener error:', e);
                }
            }
        }
    }
}

/** Default global instance */
export const deviceManager = new DeviceManager();
