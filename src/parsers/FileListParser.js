/**
 * FileListParser
 * 
 * Parses the binary file list response from HiDock devices.
 * The format was reverse-engineered from HiDock P1 device communication.
 */

/**
 * @typedef {Object} FileEntry
 * @property {string} name - Filename
 * @property {number} size - File size in bytes
 * @property {Date|null} date - Parsed date from filename (if available)
 */

export class FileListParser {
    /**
     * Parse file list from binary data
     * 
     * HiDock P1 File Entry Format:
     * - Byte 0: Entry marker (0x05)
     * - Bytes 1-2: Reserved
     * - Byte 3: Filename length (nameLen)
     * - Bytes 4 to 4+nameLen: Filename (UTF-8)
     * - Byte 4+nameLen+1 to +4: File size (Big Endian, 4 bytes)
     * - Remaining bytes: Other metadata (27 bytes total after filename)
     * 
     * @param {Uint8Array} data - Raw binary data from GET_FILE_LIST response
     * @returns {FileEntry[]} Array of parsed file entries
     */
    static parse(data) {
        const files = [];
        let offset = 0;

        while (offset < data.length) {
            // Look for entry marker 0x05
            if (data[offset] !== 0x05) {
                offset++;
                continue;
            }

            // Need at least 4 bytes for header
            if (offset + 4 > data.length) break;

            const nameLen = data[offset + 3];

            // Need enough bytes for filename
            if (offset + 4 + nameLen > data.length) break;

            // Parse filename
            const rawName = new TextDecoder().decode(
                data.slice(offset + 4, offset + 4 + nameLen)
            );
            const name = rawName.replace(/\0+$/, ''); // Clean name for display

            // Parse file size (Big Endian at offset + 4 + nameLen + 1)
            const sizeOffset = offset + 4 + nameLen + 1;
            let size = 0;
            if (sizeOffset + 4 <= data.length) {
                size = (
                    (data[sizeOffset] << 24) |
                    (data[sizeOffset + 1] << 16) |
                    (data[sizeOffset + 2] << 8) |
                    data[sizeOffset + 3]
                ) >>> 0; // Ensure unsigned
            }

            files.push({
                name,
                rawName, // Original name for device communication (may include null terminators)
                size,
                date: this.parseDateFromFilename(name)
            });

            // Move to next entry (4 + nameLen + 27 metadata bytes)
            offset += 4 + nameLen + 27;
        }

        return files;
    }

    /**
     * Parse date from HiDock filename format
     * 
     * Supported formats:
     * - "2026Jan16-100015-Rec18.hda" -> Date
     * - "20260116100015Rec18.wav" -> Date
     * 
     * @param {string} filename
     * @returns {Date|null}
     */
    static parseDateFromFilename(filename) {
        // Format: yyyyMMMdd-HHmmss (e.g., "2026Jan16-100015")
        const monthNames = {
            'Jan': 0, 'Feb': 1, 'Mar': 2, 'Apr': 3,
            'May': 4, 'Jun': 5, 'Jul': 6, 'Aug': 7,
            'Sep': 8, 'Oct': 9, 'Nov': 10, 'Dec': 11
        };

        const match1 = filename.match(/^(\d{4})([A-Za-z]{3})(\d{2})-(\d{2})(\d{2})(\d{2})/);
        if (match1) {
            const [, year, month, day, hour, min, sec] = match1;
            const monthNum = monthNames[month];
            if (monthNum !== undefined) {
                return new Date(
                    parseInt(year),
                    monthNum,
                    parseInt(day),
                    parseInt(hour),
                    parseInt(min),
                    parseInt(sec)
                );
            }
        }

        // Format: yyyyMMddHHmmss (e.g., "20260116100015")
        const match2 = filename.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/);
        if (match2) {
            const [, year, month, day, hour, min, sec] = match2;
            return new Date(
                parseInt(year),
                parseInt(month) - 1, // JavaScript months are 0-indexed
                parseInt(day),
                parseInt(hour),
                parseInt(min),
                parseInt(sec)
            );
        }

        return null;
    }

    /**
     * Format file size for display
     * @param {number} bytes
     * @returns {string}
     */
    static formatSize(bytes) {
        if (bytes === 0) return '0 B';
        const units = ['B', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(bytes) / Math.log(1024));
        return `${(bytes / Math.pow(1024, i)).toFixed(2)} ${units[i]}`;
    }
}
