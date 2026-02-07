/**
 * DeviceManager — manages WebUSB device lifecycle.
 *
 * Handles device discovery, pairing, and auto-connect.
 * Creates HiNotes API instances for connected devices.
 *
 * @module core/DeviceManager
 */

import { HiNotes } from '../api/HiNotes.js';
import { WebUSBTransport } from '../transport/WebUSBTransport.js';
import { USB_FILTERS, VENDOR_IDS, isSupportedDevice } from '../constants/devices.js';
import { Logger, LOG_LEVELS } from '../api/Logger.js';

export class DeviceManager {
  /**
   * @param {Object} [options]
   * @param {boolean} [options.autoConnect=false]
   * @param {Function} [options.onDeviceConnected]
   * @param {Function} [options.onDeviceDisconnected]
   * @param {string}   [options.logLevel='INFO']
   */
  constructor(options = {}) {
    this.autoConnect = options.autoConnect || false;
    this.onDeviceConnected = options.onDeviceConnected || (() => {});
    this.onDeviceDisconnected = options.onDeviceDisconnected || (() => {});
    this.hiNotesOptions = options.hiNotesOptions || {};

    const logLevel = LOG_LEVELS[options.logLevel] || LOG_LEVELS.INFO;
    this.logger = new Logger({ name: 'DeviceManager', level: logLevel });

    /** @type {Map<USBDevice, HiNotes>} */
    this.devices = new Map();

    // Auto-connect setup
    if (this.autoConnect && typeof navigator !== 'undefined' && navigator.usb) {
      navigator.usb.addEventListener('connect', this._onUSBConnect.bind(this));
      navigator.usb.addEventListener('disconnect', this._onUSBDisconnect.bind(this));
      this.logger.debug('USB auto-connect listeners registered');
    }
  }

  // ════════════════════════════════════════════════
  //  Device Discovery
  // ════════════════════════════════════════════════

  /**
   * Check whether WebUSB is available in this environment.
   * @returns {boolean}
   */
  static isSupported() {
    return typeof navigator !== 'undefined' && !!navigator.usb;
  }

  /**
   * Request a new device via the WebUSB picker.
   * Returns a connected HiNotes instance.
   *
   * @param {Object} [options]
   * @param {boolean} [options.connect=true] automatically connect
   * @returns {Promise<HiNotes>}
   */
  async requestDevice(options = {}) {
    if (!DeviceManager.isSupported()) {
      throw new Error('WebUSB is not supported in this environment');
    }

    const { connect = true } = options;

    this.logger.info('Requesting device via WebUSB picker');
    const usbDevice = await navigator.usb.requestDevice({ filters: USB_FILTERS });

    const hiNotes = this._createHiNotes(usbDevice);
    this.devices.set(usbDevice, hiNotes);

    if (connect) {
      await hiNotes.connect();
      this.onDeviceConnected(hiNotes);
    }

    return hiNotes;
  }

  /**
   * Connect to all already-paired devices.
   * @returns {Promise<HiNotes[]>}
   */
  async connectPairedDevices() {
    if (!DeviceManager.isSupported()) return [];

    const pairedDevices = await navigator.usb.getDevices();
    const results = [];

    for (const usbDevice of pairedDevices) {
      if (!isSupportedDevice(usbDevice.vendorId, usbDevice.productId)) continue;
      if (this.devices.has(usbDevice)) continue;

      try {
        const hiNotes = this._createHiNotes(usbDevice);
        this.devices.set(usbDevice, hiNotes);
        await hiNotes.connect();
        this.onDeviceConnected(hiNotes);
        results.push(hiNotes);
        this.logger.info('Paired device connected', { product: usbDevice.productName });
      } catch (err) {
        this.logger.error('Failed to connect paired device', { error: err.message });
      }
    }

    return results;
  }

  // ════════════════════════════════════════════════
  //  Lifecycle
  // ════════════════════════════════════════════════

  /**
   * Disconnect a specific device.
   * @param {HiNotes} hiNotes
   */
  async disconnectDevice(hiNotes) {
    await hiNotes.disconnect();
    for (const [usb, inst] of this.devices) {
      if (inst === hiNotes) { this.devices.delete(usb); break; }
    }
  }

  /**
   * Disconnect all managed devices.
   */
  async disconnectAll() {
    const promises = [];
    for (const [, hiNotes] of this.devices) {
      promises.push(hiNotes.disconnect().catch(() => {}));
    }
    await Promise.all(promises);
    this.devices.clear();
  }

  /**
   * Get all connected HiNotes instances.
   * @returns {HiNotes[]}
   */
  getConnectedDevices() {
    return [...this.devices.values()].filter(d => d.isConnected);
  }

  /**
   * Dispose the manager and clean up event listeners.
   */
  dispose() {
    if (typeof navigator !== 'undefined' && navigator.usb) {
      navigator.usb.removeEventListener('connect', this._onUSBConnect);
      navigator.usb.removeEventListener('disconnect', this._onUSBDisconnect);
    }
    this.disconnectAll();
  }

  // ════════════════════════════════════════════════
  //  Internal
  // ════════════════════════════════════════════════

  /** @private */
  _createHiNotes(usbDevice) {
    const transport = new WebUSBTransport(usbDevice);
    return new HiNotes({
      name: usbDevice.productName || 'HiDock Device',
      transport,
      ...this.hiNotesOptions,
    });
  }

  /** @private */
  async _onUSBConnect(event) {
    const usbDevice = event.device;
    if (!isSupportedDevice(usbDevice.vendorId, usbDevice.productId)) return;
    if (this.devices.has(usbDevice)) return;

    this.logger.info('USB device connected', { product: usbDevice.productName });

    try {
      const hiNotes = this._createHiNotes(usbDevice);
      this.devices.set(usbDevice, hiNotes);
      await hiNotes.connect();
      this.onDeviceConnected(hiNotes);
    } catch (err) {
      this.logger.error('Auto-connect failed', { error: err.message });
    }
  }

  /** @private */
  async _onUSBDisconnect(event) {
    const usbDevice = event.device;
    const hiNotes = this.devices.get(usbDevice);
    if (!hiNotes) return;

    this.logger.info('USB device disconnected', { product: usbDevice.productName });
    this.devices.delete(usbDevice);
    hiNotes.isConnected = false;
    this.onDeviceDisconnected(hiNotes);
  }
}
