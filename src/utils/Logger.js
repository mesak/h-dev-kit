/**
 * Logger Utility
 * 
 * Provides consistent logging with optional prefix and level filtering.
 */

/**
 * Log levels
 * @enum {number}
 */
export const LogLevel = {
    DEBUG: 0,
    INFO: 1,
    WARN: 2,
    ERROR: 3,
    NONE: 4
};

export class Logger {
    /**
     * Create a new Logger instance
     * @param {string} [prefix='HiDock'] - Prefix for log messages
     * @param {number} [level=LogLevel.INFO] - Minimum log level
     */
    constructor(prefix = 'HiDock', level = LogLevel.INFO) {
        this.prefix = prefix;
        this.level = level;
    }

    /**
     * Format a log message
     * @private
     */
    _format(level, args) {
        const timestamp = new Date().toISOString().split('T')[1].slice(0, 12);
        return [`[${timestamp}] [${this.prefix}] [${level}]`, ...args];
    }

    debug(...args) {
        if (this.level <= LogLevel.DEBUG) {
            console.debug(...this._format('DEBUG', args));
        }
    }

    info(...args) {
        if (this.level <= LogLevel.INFO) {
            console.info(...this._format('INFO', args));
        }
    }

    warn(...args) {
        if (this.level <= LogLevel.WARN) {
            console.warn(...this._format('WARN', args));
        }
    }

    error(...args) {
        if (this.level <= LogLevel.ERROR) {
            console.error(...this._format('ERROR', args));
        }
    }

    /**
     * Shorthand for info()
     */
    log(...args) {
        this.info(...args);
    }

    /**
     * Create a child logger with a sub-prefix
     * @param {string} subPrefix
     * @returns {Logger}
     */
    child(subPrefix) {
        return new Logger(`${this.prefix}:${subPrefix}`, this.level);
    }
}

/** Default logger instance */
export const defaultLogger = new Logger();
