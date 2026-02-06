/**
 * PacketCodec
 * 
 * Utility class for encoding and decoding HiDock USB packets.
 * Provides static methods for packet serialization/deserialization.
 */

import { PROTOCOL } from '../constants/protocol.js';
import { Message } from './Message.js';

export class PacketCodec {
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
     * Decode all complete packets from a buffer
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
