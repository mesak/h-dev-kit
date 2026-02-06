/**
 * PacketCodec
 * 
 * Utility class for encoding and decoding HiDock USB packets.
 * Provides static methods for packet serialization/deserialization.
 */

import { PROTOCOL } from '../constants/protocol.js';
import { Message } from './Message.js';

/**
 * Maximum reasonable body length for a single protocol packet.
 * Any packet claiming a larger body is considered invalid/corrupted.
 * Set to 2MB — well above any real device packet but catches random data.
 */
const MAX_PACKET_BODY = 2 * 1024 * 1024;

export class PacketCodec {

    /**
     * Validate whether a buffer at a given offset contains a plausible
     * protocol packet header (beyond just the 0x12 0x34 signature).
     * 
     * Checks:
     * - Command ID is in a known range
     * - Payload length is reasonable (≤ MAX_PACKET_BODY)
     * 
     * @param {Uint8Array} buffer
     * @param {number} [offset=0]
     * @returns {boolean}
     */
    static isValidPacketHeader(buffer, offset = 0) {
        if (buffer.length - offset < PROTOCOL.HEADER_LENGTH) return false;

        // Validate signature
        if (buffer[offset] !== PROTOCOL.HEADER_BYTE_1 ||
            buffer[offset + 1] !== PROTOCOL.HEADER_BYTE_2) return false;

        // Validate command ID — known ranges:
        //   0x01-0xFF: host commands (AUTH, TIME_SYNC, etc.)
        //   0x8000-0x80FF: device responses (OK, ERROR, DATA, etc.)
        const cmdId = (buffer[offset + 2] << 8) | buffer[offset + 3];
        const isHostCmd = cmdId >= 0x01 && cmdId <= 0xFF;
        const isResponse = cmdId >= 0x8000 && cmdId <= 0x80FF;
        if (!isHostCmd && !isResponse) return false;

        // Validate payload length is reasonable
        const bodyLen = (
            (buffer[offset + 8] << 24) |
            (buffer[offset + 9] << 16) |
            (buffer[offset + 10] << 8) |
            buffer[offset + 11]
        ) >>> 0;
        const actualLen = bodyLen & 0xFFFFFF;
        if (actualLen > MAX_PACKET_BODY) return false;

        return true;
    }

    /**
     * Decode a packet from a buffer
     * 
     * @param {Uint8Array} buffer - Raw data buffer
     * @param {number} [offset=0] - Starting offset in buffer
     * @param {number|null} [length=null] - Number of bytes to read (defaults to buffer length)
     * @returns {{ message: Message, bytesRead: number } | null} Decoded message and bytes consumed, or null if incomplete
     * @throws {Error} If packet has invalid signature
     */
    static decode(buffer, offset = 0, length = null) {
        const bufferLength = length !== null ? length : buffer.length;

        // Check minimum length for header
        if (bufferLength - offset < PROTOCOL.HEADER_LENGTH) {
            return null;
        }

        // Validate signature
        if (buffer[offset] !== PROTOCOL.HEADER_BYTE_1 ||
            buffer[offset + 1] !== PROTOCOL.HEADER_BYTE_2) {
            throw new Error(`Invalid packet signature at offset ${offset}`);
        }

        // Parse command ID (big-endian 16-bit)
        const cmdId = (buffer[offset + 2] << 8) | buffer[offset + 3];

        // Parse sequence (big-endian 32-bit)
        const sequence = (buffer[offset + 4] << 24) |
            (buffer[offset + 5] << 16) |
            (buffer[offset + 6] << 8) |
            buffer[offset + 7];

        // Parse payload length (big-endian 32-bit)
        const bodyLen = (buffer[offset + 8] << 24) |
            (buffer[offset + 9] << 16) |
            (buffer[offset + 10] << 8) |
            buffer[offset + 11];

        // Mask off potential metadata bits
        const actualLen = bodyLen & 0xFFFFFF;

        // Check if we have enough data for the body
        if (bufferLength - offset < PROTOCOL.HEADER_LENGTH + actualLen) {
            return null; // Incomplete packet
        }

        // Extract body
        const body = buffer.slice(
            offset + PROTOCOL.HEADER_LENGTH,
            offset + PROTOCOL.HEADER_LENGTH + actualLen
        );

        return {
            message: new Message(cmdId, sequence, body),
            bytesRead: PROTOCOL.HEADER_LENGTH + actualLen
        };
    }

    /**
     * Decode all complete packets from a buffer.
     * This method skips invalid bytes and keeps scanning — suitable for
     * receive() where we expect clean protocol responses but want resilience.
     * For download data handling, use decodeAllWithRemainder() instead.
     * @param {Uint8Array} buffer - Raw data buffer
     * @returns {Message[]} Array of decoded messages
     */
    static decodeAll(buffer) {
        const messages = [];
        let offset = 0;

        while (offset < buffer.length) {
            try {
                const result = this.decode(buffer, offset);
                if (!result) break;

                messages.push(result.message);
                offset += result.bytesRead;
            } catch (error) {
                // Skip invalid byte and try again
                offset++;
            }
        }

        return messages;
    }

    /**
     * Decode all complete packets from a buffer and return remaining bytes.
     * Unlike decodeAll(), this method does NOT skip invalid bytes — it stops
     * at the first non-protocol-header boundary so callers can handle remaining
     * data (partial packets or raw file data) appropriately.
     * 
     * @param {Uint8Array} buffer - Raw data buffer
     * @returns {{ messages: Message[], remaining: Uint8Array, isPartialPacket: boolean }}
     *   - messages: successfully decoded protocol messages
     *   - remaining: leftover bytes that could not be decoded
     *   - isPartialPacket: true if remaining is a legitimate incomplete protocol packet
     *     that should be buffered for the next transfer. false if remaining is raw data
     *     or has an invalid/implausible header (e.g., false positive 0x12 0x34 match).
     */
    static decodeAllWithRemainder(buffer) {
        const messages = [];
        let offset = 0;
        let isPartialPacket = false;

        while (offset < buffer.length) {
            // Not enough bytes for a full header
            if (buffer.length - offset < PROTOCOL.HEADER_LENGTH) {
                // Could be partial header (1-11 bytes) — only buffer if first bytes are signature
                if (buffer.length - offset >= 1 && buffer[offset] === PROTOCOL.HEADER_BYTE_1) {
                    if (buffer.length - offset === 1 || buffer[offset + 1] === PROTOCOL.HEADER_BYTE_2) {
                        isPartialPacket = true;
                    }
                }
                break;
            }

            // If the next bytes don't look like a protocol header signature, stop.
            if (buffer[offset] !== PROTOCOL.HEADER_BYTE_1 ||
                buffer[offset + 1] !== PROTOCOL.HEADER_BYTE_2) {
                break;
            }

            // Full header available — validate it looks like a real protocol packet
            if (!this.isValidPacketHeader(buffer, offset)) {
                // Header has 0x12 0x34 but invalid command ID or absurd body length.
                // This is NOT a protocol packet — it's raw data that coincidentally
                // starts with 0x12 0x34. Stop decoding; caller should treat as raw data.
                break;
            }

            const result = this.decode(buffer, offset);
            if (!result) {
                // Valid header but body is incomplete — legitimate partial packet
                isPartialPacket = true;
                break;
            }

            messages.push(result.message);
            offset += result.bytesRead;
        }

        const remaining = offset < buffer.length
            ? buffer.slice(offset)
            : new Uint8Array(0);

        return { messages, remaining, isPartialPacket };
    }

    /**
     * Create a hex dump string for debugging
     * @param {Uint8Array} data - Data to dump
     * @param {number} [bytesPerLine=16] - Bytes per line
     * @returns {string}
     */
    static hexDump(data, bytesPerLine = 16) {
        const lines = [];

        for (let i = 0; i < data.length; i += bytesPerLine) {
            const slice = data.slice(i, i + bytesPerLine);
            const hex = Array.from(slice)
                .map(b => b.toString(16).padStart(2, '0'))
                .join(' ');
            const ascii = Array.from(slice)
                .map(b => (b >= 32 && b <= 126) ? String.fromCharCode(b) : '.')
                .join('');

            lines.push(`${i.toString(16).padStart(8, '0')}  ${hex.padEnd(bytesPerLine * 3)}  ${ascii}`);
        }

        return lines.join('\n');
    }
}
