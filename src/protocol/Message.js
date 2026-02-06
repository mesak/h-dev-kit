/**
 * Message Class
 * 
 * Represents a decoded message received from the HiDock device.
 * Messages are created by the PacketCodec when parsing USB data.
 */

export class Message {
    /**
     * Create a new Message instance
     * @param {number} id - Command/Response ID
     * @param {number} sequence - Transaction sequence number
     * @param {Uint8Array} body - Message payload data
     */
    constructor(id, sequence, body) {
        /** @type {number} Command or response ID */
        this.id = id;
        /** @type {number} Transaction sequence number */
        this.sequence = sequence;
        /** @type {Uint8Array} Payload data */
        this.body = body;
    }

    /**
     * Check if this message is a success response
     * @returns {boolean}
     */
    isSuccess() {
        return (this.id & 0x8000) !== 0 && this.id !== 0x8001;
    }

    /**
     * Check if this message is an error response
     * @returns {boolean}
     */
    isError() {
        return this.id === 0x8001;
    }

    /**
     * Get the body as a UTF-8 string
     * @returns {string}
     */
    getBodyAsString() {
        return new TextDecoder('utf-8').decode(this.body);
    }

    /**
     * Get a hex dump of the body for debugging
     * @param {number} [maxBytes=64] - Maximum bytes to include
     * @returns {string}
     */
    getBodyHex(maxBytes = 64) {
        const slice = this.body.slice(0, Math.min(maxBytes, this.body.length));
        return Array.from(slice)
            .map(b => b.toString(16).padStart(2, '0'))
            .join(' ');
    }
}
