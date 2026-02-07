/**
 * h-dev-kit — Type Definitions
 *
 * HiDock device SDK based on Jensen architecture.
 */

// ── Constants ─────────────────────────────────────

export declare const COMMANDS: {
  QUERY_DEVICE_INFO: 0x01;
  GET_DEVICE_STATUS: 0x02;
  SET_DEVICE_TIME: 0x03;
  GET_DEVICE_TIME: 0x04;
  GET_DEVICE_BATTERY: 0x05;
  GET_DEVICE_STORAGE: 0x06;
  TRANSFER_FILE: 0x10;
  LIST_FILES: 0x11;
  DELETE_FILE: 0x12;
  UPLOAD_FILE: 0x13;
  GET_FILE_INFO: 0x14;
  DOWNLOAD_FILE: 0x15;
  CREATE_DIRECTORY: 0x16;
  DELETE_DIRECTORY: 0x17;
  SET_BLUETOOTH_MODE: 0x20;
  GET_BLUETOOTH_STATUS: 0x21;
  PAIR_DEVICE: 0x22;
  UNPAIR_DEVICE: 0x23;
  GET_PAIRED_DEVICES: 0x24;
  SET_AUDIO_SOURCE: 0x25;
  GET_AUDIO_SOURCE: 0x26;
  START_RECORDING: 0x30;
  STOP_RECORDING: 0x31;
  PAUSE_RECORDING: 0x32;
  GET_DEVICE_NAME: 0x33;
  SET_DEVICE_NAME: 0x34;
  FIRMWARE_UPDATE: 0x40;
  FIRMWARE_STATUS: 0x41;
  FACTORY_RESET: 0x50;
  REBOOT_DEVICE: 0x51;
  ENTER_DFU_MODE: 0x52;
  DEBUG_LOG: 0x60;
  SET_LOG_LEVEL: 0x61;
  GET_LOG_BUFFER: 0x62;
  HANDSHAKE: 0x63;
};

export declare const COMMAND_NAMES: Record<number, string>;

export declare function getCommandName(commandId: number): string;
export declare function getCommandCategory(commandId: number): string;
export declare function isValidCommand(commandId: number): boolean;
export declare function getCommandsByCategory(category: string): number[];

export declare const RESPONSE_CODES: {
  SUCCESS: 0x00;
  ERROR: 0x01;
  TIMEOUT: 0x02;
  INVALID_COMMAND: 0x03;
  INVALID_PARAMETER: 0x04;
  BUSY: 0x05;
  NOT_FOUND: 0x06;
  PERMISSION_DENIED: 0x07;
  NOT_SUPPORTED: 0x08;
  BUFFER_FULL: 0x09;
  CHECKSUM_ERROR: 0x0A;
  INCOMPLETE: 0x0B;
  ALREADY_EXISTS: 0x0C;
  CANCELLED: 0x0D;
  IN_PROGRESS: 0x0E;
};

export declare const CONNECTION_STATUS: Record<string, number>;
export declare const DEVICE_STATUS: Record<string, number>;
export declare const BATTERY_STATUS: Record<string, number>;
export declare const BLUETOOTH_STATUS: Record<string, number>;
export declare const FILE_STATUS: Record<string, number>;

export declare function getResponseMessage(code: number): string;
export declare function isSuccess(code: number): boolean;
export declare function isError(code: number): boolean;

export declare const VENDOR_IDS: { ACTIONS_MICRO: number; HIDOCK: number };
export declare const PRODUCT_IDS: { H1_SERIES: number; P1_SERIES: number; SPECIAL: number };
export declare const USB_FILTERS: Array<{ vendorId: number; productId?: number }>;
export declare function isSupportedDevice(vendorId: number, productId?: number): boolean;

export declare const PROTOCOL: {
  HEADER_SIGNATURE: number;
  HEADER_BYTE_1: number;
  HEADER_BYTE_2: number;
  HEADER_LENGTH: number;
  ENDPOINT_IN: number;
  ENDPOINT_OUT: number;
  BUFFER_SIZE: number;
  CONFIGURATION: number;
  INTERFACE: number;
  ALT_INTERFACE: number;
};

// ── Protocol ──────────────────────────────────────

export declare class ProtocolMessage {
  command: number;
  sequence: number;
  body: Uint8Array;
  metadata?: Record<string, any>;

  constructor(command: number, sequence?: number, body?: Uint8Array);
  getSize(): number;
  serialize(): Uint8Array;
  getBodyAsString(): string;
  getBodyHex(): string;
  toString(): string;

  static deserialize(buffer: Uint8Array): ProtocolMessage | null;
  static isValidPacketHeader(buffer: Uint8Array, offset?: number): boolean;
}

export interface DecodeResult {
  messages: ProtocolMessage[];
  remaining: Uint8Array;
  isPartialPacket: boolean;
}

export declare class MessageBuffer {
  constructor(maxSize?: number);
  append(data: Uint8Array): void;
  extractMessage(): { message: ProtocolMessage; bytesConsumed: number } | null;
  consume(count: number): void;
  clear(): void;

  static decodeAllWithRemainder(buffer: Uint8Array): DecodeResult;
  static decodeAll(buffer: Uint8Array): ProtocolMessage[];
}

// ── Transport ─────────────────────────────────────

export declare class WebUSBTransport {
  readonly productName: string;
  readonly vendorId: number;
  readonly productId: number;
  isOpen: boolean;

  constructor(usbDevice: USBDevice, options?: { logger?: Logger });
  open(): Promise<void>;
  close(): Promise<void>;
  send(data: Uint8Array): Promise<void>;
  receive(): Promise<Uint8Array | null>;
  receiveRaw(): Promise<any>;
  drain(timeout?: number): Promise<{ pendingTransfer: any; drained: number }>;
  resolvePendingTransfer(transferPromise: any): Promise<Uint8Array>;
}

// ── API ───────────────────────────────────────────

export declare class Command {
  constructor(commandId: number, options?: { sequence?: number });
  addByte(value: number): Command;
  addU16(value: number): Command;
  addU32(value: number): Command;
  addString(value: string, fixedLength?: number): Command;
  addBinary(data: Uint8Array): Command;
  addPadding(length: number): Command;
  validate(): boolean;
  build(): ProtocolMessage;
  clone(): Command;
  reset(): Command;
}

export declare enum LOG_LEVELS {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3,
  NONE = 4,
}

export declare class Logger {
  constructor(options?: { name?: string; level?: number; onLog?: Function });
  debug(message: string, data?: any): void;
  info(message: string, data?: any): void;
  warn(message: string, data?: any): void;
  error(message: string, data?: any): void;
  child(subName: string): Logger;
  setLevel(level: number): void;
  getHistory(options?: { level?: number; limit?: number }): any[];
  clearHistory(): void;
}

export interface DownloadOptions {
  onProgress?: (received: number, total: number) => void;
  signal?: AbortSignal;
}

export interface DeviceInfo {
  model: string;
  serial: string;
  firmwareVersion: string;
  hardwareVersion: string;
}

export declare class HiNotes {
  name: string;
  transport: WebUSBTransport;
  isConnected: boolean;
  deviceInfo: DeviceInfo | null;

  constructor(options?: {
    name?: string;
    transport?: WebUSBTransport;
    onEvent?: (event: any) => void;
    onError?: (error: Error) => void;
    requestTimeout?: number;
    autoRetry?: boolean;
    maxRetries?: number;
    logLevel?: string;
  });

  // Connection
  connect(): Promise<boolean>;
  disconnect(): Promise<boolean>;

  // Commands
  sendCommand(command: Command | ProtocolMessage, options?: {
    expectResponse?: boolean;
    timeout?: number;
  }): Promise<any>;

  // Device operations
  getDeviceInfo(): Promise<DeviceInfo>;
  getDeviceStatus(): Promise<any>;
  getBatteryLevel(): Promise<number>;
  getStorageInfo(): Promise<any>;

  // File operations
  listFiles(path?: string): Promise<any[]>;
  deleteFile(filePath: string): Promise<any>;

  // Downloads
  downloadFile(filename: string, fileSize: number, options?: DownloadOptions): Promise<Uint8Array>;
  streamDownload(filename: string, fileSize: number, writableStream: WritableStream, options?: DownloadOptions): Promise<number>;
  downloadToFile(filename: string, fileSize: number, fileHandle?: FileSystemFileHandle | null, options?: DownloadOptions): Promise<boolean>;

  // Utility
  createCommand(commandId: number): Command;
  getStatus(): { name: string; isConnected: boolean; deviceInfo: any; pendingRequests: number };
  getLogger(): Logger;
  getHandlers(): HandlerRegistry;
}

// ── Core ──────────────────────────────────────────

export declare class DeviceManager {
  constructor(options?: {
    autoConnect?: boolean;
    onDeviceConnected?: (device: HiNotes) => void;
    onDeviceDisconnected?: (device: HiNotes) => void;
    logLevel?: string;
    hiNotesOptions?: Record<string, any>;
  });

  static isSupported(): boolean;
  requestDevice(options?: { connect?: boolean }): Promise<HiNotes>;
  connectPairedDevices(): Promise<HiNotes[]>;
  disconnectDevice(device: HiNotes): Promise<void>;
  disconnectAll(): Promise<void>;
  getConnectedDevices(): HiNotes[];
  dispose(): void;
}

// ── Handlers ──────────────────────────────────────

export declare class HandlerRegistry {
  constructor(options?: { sendCommand?: Function; onError?: Function; onEvent?: Function });
  hasHandler(commandId: number): boolean;
  handleResponse(commandId: number, message: ProtocolMessage): any;
  getStatistics(): Record<string, number>;
}

export declare class DeviceHandlers {
  static handleQueryDeviceInfo(message: ProtocolMessage): any;
  static handleGetDeviceStatus(message: ProtocolMessage): any;
  static handleGetDeviceTime(message: ProtocolMessage): any;
  static handleSetDeviceTime(message: ProtocolMessage): any;
  static handleGetDeviceBattery(message: ProtocolMessage): any;
  static handleGetDeviceStorage(message: ProtocolMessage): any;
  static handleGetDeviceName(message: ProtocolMessage): any;
  static handleSetDeviceName(message: ProtocolMessage): any;
}

export declare class FileHandlers {
  static handleListFiles(message: ProtocolMessage): any;
  static handleGetFileInfo(message: ProtocolMessage): any;
  static handleDeleteFile(message: ProtocolMessage): any;
  static handleUploadFile(message: ProtocolMessage): any;
  static handleDownloadFile(message: ProtocolMessage): any;
  static handleTransferFile(message: ProtocolMessage): any;
  static handleCreateDirectory(message: ProtocolMessage): any;
  static handleDeleteDirectory(message: ProtocolMessage): any;
}

// ── Parsers ───────────────────────────────────────

export declare class FileListParser {
  static parse(data: Uint8Array): any[];
  static parseDateFromFilename(filename: string): Date | null;
  static formatSize(bytes: number): string;
}
