/**
 * DeviceHandlers — response handlers for device information and status commands.
 *
 * Based on Jensen handlers/deviceHandlers.js, converted to ES modules.
 *
 * @module handlers/DeviceHandlers
 */

import { COMMANDS } from '../constants/commands.js';
import { RESPONSE_CODES } from '../constants/statuses.js';
import { readNullTerminatedString, decodeU32BE, decodeU16BE } from '../protocol/decoder.js';

export class DeviceHandlers {
  /**
   * @param {Object} [options]
   * @param {Function} [options.onError]
   */
  constructor(options = {}) {
    this.onError = options.onError || (() => {});
    /** @type {Object<number, Function>} */
    this.handlers = {};
    this._register();
  }

  /** @private */
  _register() {
    // HiDock P1: 0x01 = AUTH (returns identifier string)
    this.handlers[COMMANDS.AUTH]              = this.handleQueryDeviceInfo.bind(this);
    this.handlers[COMMANDS.GET_DEVICE_STATUS]  = this.handleGetDeviceStatus.bind(this);
    this.handlers[COMMANDS.TIME_SYNC]          = this.handleGetDeviceTime.bind(this);
    this.handlers[COMMANDS.GET_STORAGE_INFO]   = this.handleGetDeviceStorage.bind(this);

    // Extended Jensen IDs
    this.handlers[COMMANDS.SET_DEVICE_TIME]    = this.handleSetDeviceTime.bind(this);
    this.handlers[COMMANDS.GET_DEVICE_BATTERY] = this.handleGetDeviceBattery.bind(this);
    this.handlers[COMMANDS.GET_DEVICE_NAME]    = this.handleGetDeviceName.bind(this);
    this.handlers[COMMANDS.SET_DEVICE_NAME]    = this.handleSetDeviceName.bind(this);
  }

  getHandler(commandId) { return this.handlers[commandId] || null; }
  hasHandler(commandId) { return commandId in this.handlers; }

  // ─── Handlers ───────────────────────────────────

  /** QUERY_DEVICE_INFO (0x01) → { model, serial, firmwareVersion, hardwareRevision } */
  handleQueryDeviceInfo(message) {
    const body = this._validateBody(message, 'device info');
    let o = 0;
    const status = body[o++];

    // If first byte is not SUCCESS (0x00), the device may not use a status prefix.
    // Try parsing from offset 0 in that case (treat entire body as payload).
    if (status !== RESPONSE_CODES.SUCCESS) {
      // Attempt: no status prefix — re-parse from offset 0
      o = 0;
    }

    const remaining = body.length - o;

    // Need at least 32 bytes for model(16) + serial(16)
    let model = '', serial = '', fw = '', hw = 0;

    if (remaining >= 32) {
      model  = readNullTerminatedString(body, o, 16); o += 16;
      serial = readNullTerminatedString(body, o, 16); o += 16;
    } else if (remaining > 0) {
      // Shorter body — read everything as a single text field
      model = readNullTerminatedString(body, o, remaining);
      o += remaining;
    }

    // Firmware version (4 bytes: major.minor.patch.build)
    if (o + 4 <= body.length) {
      fw = `${body[o]}.${body[o+1]}.${body[o+2]}.${body[o+3]}`; o += 4;
    }

    // Hardware revision (2 bytes)
    if (o + 2 <= body.length) {
      hw = (body[o] << 8) | body[o + 1];
    }

    return {
      status: RESPONSE_CODES.SUCCESS,
      model: model || '',
      serial: serial || '',
      firmwareVersion: fw || '',
      hardwareRevision: hw,
      timestamp: Date.now(),
    };
  }

  /** GET_DEVICE_STATUS (0x02) */
  handleGetDeviceStatus(message) {
    const body = this._validateBody(message, 'device status');
    let o = 0;
    const status = body[o++];
    if (status !== RESPONSE_CODES.SUCCESS) return this._error(status, 'device status');

    const operational = body[o++];
    const connection  = body[o++];
    const health      = body[o++];
    const uptime      = decodeU32BE(body, o);

    const opMap = { 0x00: 'idle', 0x01: 'active', 0x02: 'processing', 0x03: 'error', 0x04: 'sleeping' };
    const cnMap = { 0x00: 'disconnected', 0x01: 'usb', 0x02: 'bluetooth', 0x03: 'wifi' };

    return {
      status,
      operational: opMap[operational] || 'unknown',
      connection: cnMap[connection] || 'unknown',
      health,
      uptime,
      timestamp: Date.now(),
    };
  }

  /** GET_DEVICE_TIME (0x03) */
  handleGetDeviceTime(message) {
    const body = this._validateBody(message, 'device time');
    let o = 0;
    const status = body[o++];
    if (status !== RESPONSE_CODES.SUCCESS) return this._error(status, 'device time');

    const year = (body[o] << 8) | body[o + 1]; o += 2;
    const month = body[o++], day = body[o++];
    const hour = body[o++], minute = body[o++], second = body[o++];

    const date = new Date(year, month - 1, day, hour, minute, second);
    return { status, year, month, day, hour, minute, second, date, iso: date.toISOString(), timestamp: Date.now() };
  }

  /** SET_DEVICE_TIME (0x04) */
  handleSetDeviceTime(message) {
    const body = this._validateBody(message, 'set time');
    const status = body[0];
    if (status !== RESPONSE_CODES.SUCCESS) return this._error(status, 'set time');
    return { status, success: true, timestamp: Date.now() };
  }

  /** GET_DEVICE_BATTERY (0x05) */
  handleGetDeviceBattery(message) {
    const body = this._validateBody(message, 'battery');
    let o = 0;
    const status = body[o++];
    if (status !== RESPONSE_CODES.SUCCESS) return this._error(status, 'battery');

    const level = body[o++];
    const health = body[o++];
    const charging = body[o++];
    const voltage = (body[o] << 8) | body[o + 1]; o += 2;

    const chargingMap = { 0x00: 'discharging', 0x01: 'charging', 0x02: 'full', 0x03: 'error' };
    return {
      status,
      percentage: level,
      health,
      charging: chargingMap[charging] || 'unknown',
      voltage,
      timestamp: Date.now(),
    };
  }

  /** GET_DEVICE_STORAGE (0x06) */
  handleGetDeviceStorage(message) {
    const body = this._validateBody(message, 'storage');
    let o = 0;
    const status = body[o++];
    if (status !== RESPONSE_CODES.SUCCESS) return this._error(status, 'storage');

    const total = decodeU32BE(body, o); o += 4;
    const used  = decodeU32BE(body, o); o += 4;
    const free  = total - used;

    return {
      status, total, used, free,
      totalMB: (total / 1024 / 1024).toFixed(2),
      usedMB:  (used / 1024 / 1024).toFixed(2),
      freeMB:  (free / 1024 / 1024).toFixed(2),
      timestamp: Date.now(),
    };
  }

  /** GET_DEVICE_NAME (0x33) */
  handleGetDeviceName(message) {
    const body = this._validateBody(message, 'device name');
    const status = body[0];
    if (status !== RESPONSE_CODES.SUCCESS) return this._error(status, 'device name');
    const name = readNullTerminatedString(body, 1, 32);
    return { status, name, timestamp: Date.now() };
  }

  /** SET_DEVICE_NAME (0x34) */
  handleSetDeviceName(message) {
    const body = this._validateBody(message, 'set device name');
    const status = body[0];
    if (status !== RESPONSE_CODES.SUCCESS) return this._error(status, 'set device name');
    return { status, success: true, timestamp: Date.now() };
  }

  // ─── Helpers ────────────────────────────────────

  /** @private */
  _validateBody(message, label) {
    if (!message || !message.body) throw new Error(`Invalid ${label} response: missing body`);
    return message.body;
  }

  /** @private */
  _error(status, label) {
    const msg = `${label} failed with status: 0x${status.toString(16)}`;
    this.onError(msg);
    return { status, error: msg };
  }
}
