/**
 * Jensen Device Constants Module
 * 
 * Central export point for all Jensen device constants including
 * commands, keymaps, and status codes.
 * 
 * @module constants
 */

const commands = require('./commands');
const keymap = require('./keymap');
const statuses = require('./statuses');

/**
 * Export all constant modules
 */
module.exports = {
  commands,
  keymap,
  statuses,
  
  // Convenience exports for direct access
  COMMANDS: commands.COMMANDS,
  COMMAND_NAMES: commands.COMMAND_NAMES,
  COMMAND_CATEGORIES: commands.COMMAND_CATEGORIES,
  
  DEFAULT_SHORTCUTS: keymap.DEFAULT_SHORTCUTS,
  SHORTCUT_CATEGORIES: keymap.SHORTCUT_CATEGORIES,
  MODIFIERS: keymap.MODIFIERS,
  SPECIAL_KEYS: keymap.SPECIAL_KEYS,
  
  RESPONSE_STATUS: statuses.RESPONSE_STATUS,
  DEVICE_STATUS: statuses.DEVICE_STATUS,
  CONNECTION_STATUS: statuses.CONNECTION_STATUS,
  BATTERY_STATUS: statuses.BATTERY_STATUS,
  BLUETOOTH_STATUS: statuses.BLUETOOTH_STATUS,
  FILE_STATUS: statuses.FILE_STATUS,
  MONITORING_STATUS: statuses.MONITORING_STATUS,
  STATUS_SEVERITY: statuses.STATUS_SEVERITY,
};
