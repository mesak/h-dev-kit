/**
 * HiDock USB Command IDs
 * 
 * Command identifiers for device communication.
 * These were reverse-engineered from the official HiNotes website.
 */

/** USB Commands for HiDock device communication */
export const COMMANDS = {
    // ==================== Connection ====================
    /** Initial connection/authentication handshake */
    AUTH: 0x01,

    // ==================== Time Sync ====================
    /** Synchronize device clock with host */
    TIME_SYNC: 0x03,

    // ==================== File Operations ====================
    /** Get list of recordings on device */
    GET_FILE_LIST: 0x04,
    /** Request file transfer (download) */
    TRANSFER_FILE: 0x05,
    /** Get storage capacity information */
    GET_STORAGE_INFO: 0x06,

    // ==================== Device Status ====================
    /** Get device status (battery level, etc.) */
    GET_DEVICE_STATUS: 0x0b,

    // ==================== Keep-Alive ====================
    /** Heartbeat packet to maintain connection */
    HEARTBEAT: 0x12,

    // ==================== Response Types ====================
    /** Success response from device */
    RESPONSE_OK: 0x8000,
    /** Error response from device */
    RESPONSE_ERROR: 0x8001,
    /** Data response from device */
    RESPONSE_DATA: 0x8002
};

/**
 * Get human-readable name for a command ID
 * @param {number} commandId - The command ID
 * @returns {string} Human-readable command name
 */
export function getCommandName(commandId) {
    const entries = Object.entries(COMMANDS);
    const found = entries.find(([, value]) => value === commandId);
    return found ? found[0] : `UNKNOWN_0x${commandId.toString(16).padStart(4, '0')}`;
}
