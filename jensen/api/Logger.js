/**
 * @file Logger.js
 * @description Logging utility for Jensen API operations
 * 
 * Provides structured logging with different log levels (DEBUG, INFO, WARN, ERROR)
 * and various output options including console, file, and custom handlers.
 */

/**
 * Logger levels enumeration
 * @enum {number}
 */
const LOG_LEVELS = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3,
  NONE: 4,
};

/**
 * Logger - Utility class for structured logging
 * @class
 */
class Logger {
  /**
   * Create a new Logger instance
   * @param {Object} options - Logger configuration
   * @param {string} [options.name='Jensen'] - Logger name/label
   * @param {number} [options.level=LOG_LEVELS.INFO] - Minimum log level to output
   * @param {boolean} [options.useConsole=true] - Output to console
   * @param {boolean} [options.useTimestamp=true] - Include timestamps
   * @param {Function} [options.onLog] - Custom log handler callback
   * @param {number} [options.maxHistorySize=1000] - Max log entries to keep in history
   */
  constructor(options = {}) {
    this.name = options.name || 'Jensen';
    this.level = options.level !== undefined ? options.level : LOG_LEVELS.INFO;
    this.useConsole = options.useConsole !== false;
    this.useTimestamp = options.useTimestamp !== false;
    this.onLog = options.onLog || null;
    this.maxHistorySize = options.maxHistorySize || 1000;
    this.history = [];
    this.startTime = Date.now();
  }

  /**
   * Check if a log level is enabled
   * @param {number} level - Log level to check
   * @returns {boolean} True if level should be logged
   */
  isLevelEnabled(level) {
    return level >= this.level && level !== LOG_LEVELS.NONE;
  }

  /**
   * Format a log message with timestamp and level info
   * @private
   * @param {string} levelName - Log level name
   * @param {string} message - Log message
   * @param {Object} [metadata] - Additional metadata
   * @returns {string} Formatted log message
   */
  formatMessage(levelName, message, metadata) {
    const parts = [];

    if (this.useTimestamp) {
      const elapsed = Date.now() - this.startTime;
      parts.push(`[${elapsed}ms]`);
    }

    parts.push(`[${this.name}]`);
    parts.push(`[${levelName}]`);
    parts.push(message);

    let formatted = parts.join(' ');

    if (metadata && Object.keys(metadata).length > 0) {
      formatted += ' ' + JSON.stringify(metadata);
    }

    return formatted;
  }

  /**
   * Add a log entry to history
   * @private
   * @param {Object} entry - Log entry to add
   */
  addToHistory(entry) {
    this.history.push(entry);
    if (this.history.length > this.maxHistorySize) {
      this.history.shift();
    }
  }

  /**
   * Internal logging method
   * @private
   * @param {number} level - Log level
   * @param {string} levelName - Log level name
   * @param {string} message - Log message
   * @param {Object} [metadata] - Additional metadata
   */
  log(level, levelName, message, metadata) {
    if (!this.isLevelEnabled(level)) {
      return;
    }

    const formatted = this.formatMessage(levelName, message, metadata);
    const entry = {
      timestamp: new Date().toISOString(),
      level: levelName,
      message,
      metadata: metadata || {},
      formatted,
    };

    this.addToHistory(entry);

    if (this.useConsole) {
      const consoleMethod = this.getConsoleMethod(level);
      consoleMethod(formatted);
    }

    if (this.onLog) {
      this.onLog(entry);
    }
  }

  /**
   * Get appropriate console method for log level
   * @private
   * @param {number} level - Log level
   * @returns {Function} Console method (log, info, warn, error)
   */
  getConsoleMethod(level) {
    switch (level) {
      case LOG_LEVELS.ERROR:
        return console.error;
      case LOG_LEVELS.WARN:
        return console.warn;
      case LOG_LEVELS.INFO:
        return console.info;
      case LOG_LEVELS.DEBUG:
      default:
        return console.log;
    }
  }

  /**
   * Log a debug message
   * @param {string} message - Log message
   * @param {Object} [metadata] - Additional metadata
   */
  debug(message, metadata) {
    this.log(LOG_LEVELS.DEBUG, 'DEBUG', message, metadata);
  }

  /**
   * Log an info message
   * @param {string} message - Log message
   * @param {Object} [metadata] - Additional metadata
   */
  info(message, metadata) {
    this.log(LOG_LEVELS.INFO, 'INFO', message, metadata);
  }

  /**
   * Log a warning message
   * @param {string} message - Log message
   * @param {Object} [metadata] - Additional metadata
   */
  warn(message, metadata) {
    this.log(LOG_LEVELS.WARN, 'WARN', message, metadata);
  }

  /**
   * Log an error message
   * @param {string} message - Log message
   * @param {Object} [metadata] - Additional metadata
   */
  error(message, metadata) {
    this.log(LOG_LEVELS.ERROR, 'ERROR', message, metadata);
  }

  /**
   * Get log history
   * @param {Object} [options] - Filter options
   * @param {string} [options.level] - Filter by level (DEBUG, INFO, WARN, ERROR)
   * @param {number} [options.limit] - Limit number of entries returned
   * @returns {Array<Object>} Log history entries
   */
  getHistory(options = {}) {
    let entries = [...this.history];

    if (options.level) {
      entries = entries.filter(e => e.level === options.level);
    }

    if (options.limit && options.limit > 0) {
      entries = entries.slice(-options.limit);
    }

    return entries;
  }

  /**
   * Clear log history
   */
  clearHistory() {
    this.history = [];
  }

  /**
   * Get formatted log report
   * @param {number} [limit] - Max entries to include
   * @returns {string} Formatted log report
   */
  getReport(limit = 50) {
    const entries = this.getHistory({ limit });
    return entries.map(e => e.formatted).join('\n');
  }

  /**
   * Set log level
   * @param {number} level - New log level
   */
  setLevel(level) {
    this.level = level;
  }
}

module.exports = {
  Logger,
  LOG_LEVELS,
};
