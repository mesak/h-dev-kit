/**
 * TypeScript type definitions for hidock-connector
 */

// ==================== Constants ====================

export declare const VENDOR_IDS: {
    readonly ACTIONS_MICRO: 4310;
    readonly HIDOCK: 14471;
};

export declare const PRODUCT_IDS: {
    readonly H1_SERIES: readonly [45068, 45069, 45070];
    readonly P1_SERIES: readonly [256, 257, 258, 259];
    readonly SPECIAL: readonly [8256, 576];
};

export declare const USB_FILTERS: ReadonlyArray<{
    vendorId: number;
    productId: number;
}>;

export declare function isSupportedDevice(vendorId: number, productId: number): boolean;

export declare const PROTOCOL: {
    readonly HEADER_SIGNATURE: 0x1234;
    readonly HEADER_BYTE_1: 0x12;
    readonly HEADER_BYTE_2: 0x34;
    readonly HEADER_LENGTH: 12;
    readonly ENDPOINT_IN: 2;
    readonly ENDPOINT_OUT: 1;
    readonly BUFFER_SIZE: 512000;
    readonly CONFIGURATION: 1;
    readonly INTERFACE: 0;
    readonly ALT_INTERFACE: 0;
};

export declare const COMMANDS: {
    readonly AUTH: 0x01;
    readonly TIME_SYNC: 0x03;
    readonly GET_FILE_LIST: 0x04;
    readonly TRANSFER_FILE: 0x05;
    readonly GET_STORAGE_INFO: 0x06;
    readonly GET_DEVICE_STATUS: 0x0b;
    readonly HEARTBEAT: 0x12;
    readonly RESPONSE_OK: 0x8000;
    readonly RESPONSE_ERROR: 0x8001;
    readonly RESPONSE_DATA: 0x8002;
};

export declare function getCommandName(commandId: number): string;

// ==================== Protocol ====================

export declare class Message {
    id: number;
    sequence: number;
    body: Uint8Array;

    constructor(id: number, sequence: number, body: Uint8Array);
    isSuccess(): boolean;
    isError(): boolean;
    getBodyAsString(): string;
    getBodyHex(maxBytes?: number): string;
}

export declare class Command {
    id: number;
    sequence: number;
    body: Uint8Array;

    constructor(id: number, sequence: number, body?: Uint8Array | null);
    build(): Uint8Array;
    static withString(id: number, sequence: number, text: string): Command;
}

export declare class PacketCodec {
    static decode(buffer: Uint8Array, offset?: number, length?: number | null): {
        message: Message;
        bytesRead: number;
    } | null;
    static decodeAll(buffer: Uint8Array): Message[];
    static decodeAllWithRemainder(buffer: Uint8Array): {
        messages: Message[];
        remaining: Uint8Array;
        isPartialPacket: boolean;
    };
    static isValidPacketHeader(buffer: Uint8Array, offset?: number): boolean;
    static hexDump(data: Uint8Array, bytesPerLine?: number): string;
}

// ==================== Core ====================

export interface DeviceInfo {
    serialNumber: string;
    productName: string;
    vendorId: number;
    productId: number;
}

export interface FileEntry {
    name: string;
    rawName: string;
    size: number;
    date: Date | null;
}

export interface DownloadOptions {
    onProgress?: (received: number, total: number) => void;
    signal?: AbortSignal;
}

export declare class HiDockDevice {
    device: USBDevice;
    isConnected: boolean;

    constructor(usbDevice: USBDevice, options?: { logger?: Logger });

    connect(): Promise<void>;
    disconnect(): Promise<void>;

    drainStaleData(timeout?: number): Promise<{ pendingTransfer: Promise<USBInTransferResult> | null; drained: number }>;

    getDeviceInfo(retries?: number): Promise<DeviceInfo>;
    getFileList(): Promise<FileEntry[]>;

    downloadFile(filename: string, fileSize: number, options?: DownloadOptions): Promise<Uint8Array>;
    streamDownload(filename: string, fileSize: number, writableStream: WritableStream, options?: DownloadOptions): Promise<number>;
    downloadToFile(filename: string, fileSize: number, fileHandle?: FileSystemFileHandle | null, options?: DownloadOptions): Promise<boolean>;

    sendCommand(commandId: number, body?: Uint8Array | null): Promise<void>;
    receive(timeout?: number): Promise<Message[]>;
}

export interface DeviceManagerOptions {
    logger?: Logger;
    autoConnect?: boolean;
}

export declare class DeviceManager {
    constructor(options?: DeviceManagerOptions);

    requestDevice(): Promise<HiDockDevice>;
    connectPairedDevices(): Promise<HiDockDevice[]>;
    getConnectedDevices(): HiDockDevice[];
    getDevice(usbDevice: USBDevice): HiDockDevice | undefined;

    onConnect(callback: (device: HiDockDevice) => void): void;
    onDisconnect(callback: (device: HiDockDevice) => void): void;
    offConnect(callback: (device: HiDockDevice) => void): void;
    offDisconnect(callback: (device: HiDockDevice) => void): void;

    disconnectAll(): Promise<void>;
    dispose(): void;
}

export declare const deviceManager: DeviceManager;

// ==================== Parsers ====================

export declare class FileListParser {
    static parse(data: Uint8Array): FileEntry[];
    static parseDateFromFilename(filename: string): Date | null;
    static formatSize(bytes: number): string;
}

// ==================== Utils ====================

export declare const LogLevel: {
    readonly DEBUG: 0;
    readonly INFO: 1;
    readonly WARN: 2;
    readonly ERROR: 3;
    readonly NONE: 4;
};

export declare class Logger {
    prefix: string;
    level: number;

    constructor(prefix?: string, level?: number);
    debug(...args: any[]): void;
    info(...args: any[]): void;
    warn(...args: any[]): void;
    error(...args: any[]): void;
    log(...args: any[]): void;
    child(subPrefix: string): Logger;
}

export declare const defaultLogger: Logger;

// ==================== Convenience Functions ====================

export declare function connect(): Promise<HiDockDevice>;
export declare function autoConnect(): Promise<HiDockDevice[]>;
