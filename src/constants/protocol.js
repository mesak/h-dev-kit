/**
 * HiDock USB Protocol Constants
 * 
 * Low-level USB communication parameters for HiDock devices.
 */

/** Protocol configuration for USB communication */
export const PROTOCOL = {
    /** Packet header signature (0x1234) - first two bytes of every valid packet */
    HEADER_SIGNATURE: 0x1234,
    /** First byte of header signature */
    HEADER_BYTE_1: 0x12,
    /** Second byte of header signature */
    HEADER_BYTE_2: 0x34,
    /** Total header length in bytes (signature + command + sequence + length) */
    HEADER_LENGTH: 12,

    /** USB Endpoints */
    /** Endpoint number for receiving data from device (IN) */
    ENDPOINT_IN: 2,
    /** Endpoint number for sending data to device (OUT) */
    ENDPOINT_OUT: 1,

    /** Buffer configuration */
    /** Default buffer size for USB transfers (512KB) */
    BUFFER_SIZE: 512000,

    /** USB interface configuration */
    /** Configuration value to select */
    CONFIGURATION: 1,
    /** Interface number to claim */
    INTERFACE: 0,
    /** Alternate interface setting */
    ALT_INTERFACE: 0
};

/**
 * Packet structure reference:
 * 
 * | Offset | Size | Field          | Description                    |
 * |--------|------|----------------|--------------------------------|
 * | 0-1    | 2    | Signature      | Always 0x12 0x34               |
 * | 2-3    | 2    | Command ID     | Big-endian command identifier  |
 * | 4-7    | 4    | Sequence       | Big-endian transaction ID      |
 * | 8-11   | 4    | Payload Length | Big-endian byte count          |
 * | 12+    | N    | Payload        | Command-specific data          |
 */
