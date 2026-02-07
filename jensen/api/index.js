/**
 * @file index.js
 * @description API module exports
 * 
 * Provides the public API for the Jensen device library's high-level interface.
 */

const { Jensen } = require('./Jensen');
const { Command } = require('./Command');
const { Logger, LOG_LEVELS } = require('./Logger');

/**
 * Create a new Jensen API instance
 * @param {Object} [options] - Configuration options
 * @returns {Jensen} Jensen API instance
 */
function createJensen(options) {
  return new Jensen(options);
}

module.exports = {
  // Main API class
  Jensen,
  createJensen,

  // Command builder
  Command,

  // Logging utilities
  Logger,
  LOG_LEVELS,

  // Convenience export
  default: Jensen,
};
