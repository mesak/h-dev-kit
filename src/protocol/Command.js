/**
 * Command Class
 * 
 * Represents a command to be sent to the HiDock device.
 * Commands are serialized into USB packets by the build() method.
 */

import { PROTOCOL } from '../constants/protocol.js';

export class Command {
    /**
     * Create a new Command instance
     * @param {number} id - Command ID (see COMMANDS constants)
     * @param {number} sequence - Transaction sequence number
     * @param {Uint8Array|null} [body=null] - Optional payload data
     */
    constructor(id, sequence, body = null) {
        /** @type {number} Command ID */
        this.id = id;
        /** @type {number} Sequence number for this transaction */
        this.sequence = sequence;
        /** @type {Uint8Array} Payload data */
        this.body = body || new Uint8Array(0);
    }

    /**
     * Build the command into a USB packet
     * 
     * Packet format:
     * - Bytes 0-1:  Signature (0x12 0x34)
     * - Bytes 2-3:  Command ID (big-endian)
     * - Bytes 4-7:  Sequence number (big-endian)
     * - Bytes 8-11: Payload length (big-endian)
     * - Bytes 12+:  Payload data
     * 
     * @returns {Uint8Array} Serialized packet ready for USB transfer
     */
    build() {
        const bodyLen = this.body.length;
        const packet = new Uint8Array(PROTOCOL.HEADER_LENGTH + bodyLen);

        // Signature
        packet[0] = PROTOCOL.HEADER_BYTE_1;
        packet[1] = PROTOCOL.HEADER_BYTE_2;

        // Command ID (big-endian 16-bit)
        packet[2] = (this.id >> 8) & 0xFF;
        packet[3] = this.id & 0xFF;

        // Sequence number (big-endian 32-bit)
        packet[4] = (this.sequence >> 24) & 0xFF;
        packet[5] = (this.sequence >> 16) & 0xFF;
        packet[6] = (this.sequence >> 8) & 0xFF;
        packet[7] = this.sequence & 0xFF;

        // Payload length (big-endian 32-bit)
        packet[8] = (bodyLen >> 24) & 0xFF;
        packet[9] = (bodyLen >> 16) & 0xFF;
        packet[10] = (bodyLen >> 8) & 0xFF;
        packet[11] = bodyLen & 0xFF;

        // Payload data
        if (bodyLen > 0) {
            packet.set(this.body, PROTOCOL.HEADER_LENGTH);
        }

        return packet;
    }

    /**
     * Create a command with a string payload
     * @param {number} id - Command ID
     * @param {number} sequence - Sequence number
     * @param {string} text - String to encode as UTF-8 payload
     * @returns {Command}
     */
    static withString(id, sequence, text) {
        const body = new TextEncoder().encode(text);
        return new Command(id, sequence, body);
    }
}
