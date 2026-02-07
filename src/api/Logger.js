/**
 * Logger — structured logging utility.
 *
 * Based on Jensen api/Logger.js, converted to ES modules.
 *
 * @module api/Logger
 */

/** @enum {number} */
export const LOG_LEVELS = {
  DEBUG: 0,
  INFO:  1,
  WARN:  2,
  ERROR: 3,
  NONE:  4,
};

export class Logger {
  /**
   * @param {Object} [options]
   * @param {string}   [options.name='HiNotes']
   * @param {number}   [options.level=LOG_LEVELS.INFO]
   * @param {boolean}  [options.useConsole=true]
   * @param {boolean}  [options.useTimestamp=true]
   * @param {Function} [options.onLog]
   * @param {number}   [options.maxHistorySize=1000]
   */
  constructor(options = {}) {
    if (typeof options === 'string') {
      // Legacy: new Logger('prefix')
      options = { name: options };
    }
    this.name = options.name || 'HiNotes';
    this.level = options.level ?? LOG_LEVELS.INFO;
    this.useConsole = options.useConsole !== false;
    this.useTimestamp = options.useTimestamp !== false;
    this.onLog = options.onLog || null;
    this.maxHistorySize = options.maxHistorySize || 1000;
    /** @type {Object[]} */
    this.history = [];
    this.startTime = Date.now();
  }

  isLevelEnabled(level) {
    return level >= this.level && level !== LOG_LEVELS.NONE;
  }

  /** @private */
  _format(levelName, message, metadata) {
    const parts = [];
    if (this.useTimestamp) parts.push(`[${Date.now() - this.startTime}ms]`);
    parts.push(`[${this.name}]`);
    parts.push(`[${levelName}]`);
    parts.push(message);
    let formatted = parts.join(' ');
    if (metadata && Object.keys(metadata).length > 0) {
      formatted += ' ' + JSON.stringify(metadata);
    }
    return formatted;
  }

  /** @private */
  _log(level, levelName, message, metadata) {
    if (!this.isLevelEnabled(level)) return;

    const formatted = this._format(levelName, message, metadata);
    const entry = { timestamp: new Date().toISOString(), level: levelName, message, metadata: metadata || {}, formatted };

    this.history.push(entry);
    if (this.history.length > this.maxHistorySize) this.history.shift();

    if (this.useConsole) {
      const fn = level === LOG_LEVELS.ERROR ? console.error
               : level === LOG_LEVELS.WARN ? console.warn
               : level === LOG_LEVELS.INFO ? console.info
               : console.log;
      fn(formatted);
    }

    if (this.onLog) this.onLog(entry);
  }

  debug(message, metadata) { this._log(LOG_LEVELS.DEBUG, 'DEBUG', message, metadata); }
  info(message, metadata)  { this._log(LOG_LEVELS.INFO,  'INFO',  message, metadata); }
  warn(message, metadata)  { this._log(LOG_LEVELS.WARN,  'WARN',  message, metadata); }
  error(message, metadata) { this._log(LOG_LEVELS.ERROR, 'ERROR', message, metadata); }
  log(message, metadata)   { this.info(message, metadata); }

  /** Create a child logger with sub-prefix. */
  child(subName) {
    return new Logger({
      name: `${this.name}:${subName}`,
      level: this.level,
      useConsole: this.useConsole,
      useTimestamp: this.useTimestamp,
      onLog: this.onLog,
      maxHistorySize: this.maxHistorySize,
    });
  }

  /** Get log history, optionally filtered. */
  getHistory(options = {}) {
    let entries = [...this.history];
    if (options.level) entries = entries.filter(e => e.level === options.level);
    if (options.limit && options.limit > 0) entries = entries.slice(-options.limit);
    return entries;
  }

  clearHistory() { this.history = []; }

  setLevel(level) { this.level = level; }
}
