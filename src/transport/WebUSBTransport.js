/**
 * WebUSBTransport — transport layer for WebUSB communication.
 *
 * Implements the transport interface expected by the HiNotes API:
 *   open(), close(), send(data), receive(), drain()
 *
 * Wraps browser navigator.usb operations and handles USB configuration,
 * interface claiming, and bulk transfer I/O.
 *
 * @module transport/WebUSBTransport
 */

import { PROTOCOL } from '../constants/protocol.js';

export class WebUSBTransport {
  /**
   * @param {USBDevice} usbDevice — WebUSB device object
   * @param {Object} [options]
   * @param {number} [options.bufferSize] — read buffer size (default PROTOCOL.BUFFER_SIZE)
   * @param {Function} [options.onLog] — optional log callback
   */
  constructor(usbDevice, options = {}) {
    /** @type {USBDevice} */
    this.device = usbDevice;
    /** @type {number} */
    this.bufferSize = options.bufferSize || PROTOCOL.BUFFER_SIZE;
    /** @type {boolean} */
    this.isOpen = false;
    /** @private */
    this._onLog = options.onLog || (() => {});
  }

  // ─── Lifecycle ──────────────────────────────────

  /**
   * Open the USB device and claim the communication interface.
   */
  async open() {
    if (this.isOpen) return;

    await this.device.open();

    if (this.device.configuration === null) {
      await this.device.selectConfiguration(PROTOCOL.CONFIGURATION);
    }

    await this.device.claimInterface(PROTOCOL.INTERFACE);

    if (PROTOCOL.ALT_INTERFACE !== 0) {
      await this.device.selectAlternateInterface(
        PROTOCOL.INTERFACE,
        PROTOCOL.ALT_INTERFACE,
      );
    }

    this.isOpen = true;
    this._onLog('Transport opened');
  }

  /**
   * Close the USB device and release the interface.
   */
  async close() {
    if (!this.isOpen) return;

    try {
      await this.device.releaseInterface(PROTOCOL.INTERFACE);
      await this.device.close();
    } catch {
      // ignore close errors
    } finally {
      this.isOpen = false;
      this._onLog('Transport closed');
    }
  }

  // ─── Data I/O ───────────────────────────────────

  /**
   * Send raw binary data to the device (OUT endpoint).
   * @param {Uint8Array} data
   */
  async send(data) {
    if (!this.isOpen) throw new Error('Transport not open');
    await this.device.transferOut(PROTOCOL.ENDPOINT_OUT, data);
  }

  /**
   * Receive raw binary data from the device (IN endpoint).
   * Returns null if no data or empty read.
   *
   * @returns {Promise<Uint8Array|null>}
   */
  async receive() {
    if (!this.isOpen) throw new Error('Transport not open');

    try {
      const result = await this.device.transferIn(
        PROTOCOL.ENDPOINT_IN,
        this.bufferSize,
      );

      if (!result.data || result.data.byteLength === 0) return null;
      return new Uint8Array(result.data.buffer);
    } catch (err) {
      if (err.name === 'NetworkError' || err.name === 'AbortError') return null;
      throw err;
    }
  }

  /**
   * Start a transferIn and return the raw Promise.
   * Used for drain logic where we need to race with a timeout.
   *
   * @returns {Promise<USBInTransferResult>}
   */
  receiveRaw() {
    if (!this.isOpen) throw new Error('Transport not open');
    return this.device.transferIn(PROTOCOL.ENDPOINT_IN, this.bufferSize);
  }

  /**
   * Drain stale data from the USB IN buffer.
   *
   * Previous commands may leave residual data in the USB driver's read buffer.
   * This consumes that data before starting a new operation.
   *
   * Uses Promise.race with a timeout: if transferIn doesn't resolve within
   * the timeout, the buffer is considered empty.
   *
   * @param {number} [timeout=100] — timeout in ms
   * @returns {Promise<{ pendingTransfer: Promise|null, drained: number }>}
   */
  async drain(timeout = 100) {
    let pendingTransfer = null;
    let drained = 0;
    const SENTINEL = '__drain_timeout__';

    while (drained < 10) {
      const transferPromise = pendingTransfer || this.receiveRaw();
      pendingTransfer = null;

      const timeoutPromise = new Promise(resolve =>
        setTimeout(() => resolve(SENTINEL), timeout),
      );

      const result = await Promise.race([transferPromise, timeoutPromise]);

      if (result === SENTINEL) {
        // No data within timeout — buffer is empty.
        // Keep the still-pending transferIn for caller to reuse.
        pendingTransfer = transferPromise;
        break;
      }

      if (result.data && result.data.byteLength > 0) {
        drained++;
        this._onLog(`Drain: discarded ${result.data.byteLength} stale bytes (round ${drained})`);
      } else {
        break;
      }
    }

    return { pendingTransfer, drained };
  }

  /**
   * Resolve a pending transferIn result into a Uint8Array.
   * @param {Promise<USBInTransferResult>} transferPromise
   * @returns {Promise<Uint8Array|null>}
   */
  async resolvePendingTransfer(transferPromise) {
    try {
      const result = await transferPromise;
      if (!result.data || result.data.byteLength === 0) return null;
      return new Uint8Array(result.data.buffer);
    } catch {
      return null;
    }
  }

  // ─── Info ───────────────────────────────────────

  /** Device product name. */
  get productName() {
    return this.device.productName || 'Unknown';
  }

  /** Device vendor ID. */
  get vendorId() {
    return this.device.vendorId;
  }

  /** Device product ID. */
  get productId() {
    return this.device.productId;
  }
}
