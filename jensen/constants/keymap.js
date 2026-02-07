/**
 * Jensen Device Keyboard Shortcuts and Keymap Configuration
 * 
 * This module contains keyboard shortcut mappings and configuration for
 * the Jensen device communication interface.
 * 
 * @module constants/keymap
 */

/**
 * Keyboard modifier keys
 * @enum {string}
 */
const MODIFIERS = {
  CTRL: 'ctrl',
  ALT: 'alt',
  SHIFT: 'shift',
  META: 'meta', // Windows or Command key
};

/**
 * Special function keys
 * @enum {string}
 */
const SPECIAL_KEYS = {
  ENTER: 'Enter',
  ESCAPE: 'Escape',
  TAB: 'Tab',
  BACKSPACE: 'Backspace',
  DELETE: 'Delete',
  INSERT: 'Insert',
  HOME: 'Home',
  END: 'End',
  PAGE_UP: 'PageUp',
  PAGE_DOWN: 'PageDown',
  ARROW_UP: 'ArrowUp',
  ARROW_DOWN: 'ArrowDown',
  ARROW_LEFT: 'ArrowLeft',
  ARROW_RIGHT: 'ArrowRight',
  F1: 'F1',
  F2: 'F2',
  F3: 'F3',
  F4: 'F4',
  F5: 'F5',
  F6: 'F6',
  F7: 'F7',
  F8: 'F8',
  F9: 'F9',
  F10: 'F10',
  F11: 'F11',
  F12: 'F12',
};

/**
 * Default keyboard shortcuts for device operations
 * Format: 'keys': { action, description }
 * @type {Object}
 */
const DEFAULT_SHORTCUTS = {
  // Connection management
  'ctrl+k': {
    action: 'CONNECT_DEVICE',
    description: 'Connect to Jensen device',
    category: 'connection',
  },
  'ctrl+shift+k': {
    action: 'DISCONNECT_DEVICE',
    description: 'Disconnect from Jensen device',
    category: 'connection',
  },
  
  // File operations
  'ctrl+o': {
    action: 'OPEN_FILE_BROWSER',
    description: 'Open device file browser',
    category: 'file_operations',
  },
  'ctrl+u': {
    action: 'UPLOAD_FILE',
    description: 'Upload file to device',
    category: 'file_operations',
  },
  'ctrl+d': {
    action: 'DOWNLOAD_FILE',
    description: 'Download file from device',
    category: 'file_operations',
  },
  'delete': {
    action: 'DELETE_FILE',
    description: 'Delete selected file',
    category: 'file_operations',
  },
  
  // Device control
  'f5': {
    action: 'REFRESH_STATUS',
    description: 'Refresh device status',
    category: 'device_control',
  },
  'ctrl+i': {
    action: 'DEVICE_INFO',
    description: 'Show device information',
    category: 'device_info',
  },
  'ctrl+shift+r': {
    action: 'REBOOT_DEVICE',
    description: 'Reboot the device',
    category: 'device_control',
  },
  
  // Bluetooth operations
  'ctrl+b': {
    action: 'SCAN_BLUETOOTH',
    description: 'Scan for Bluetooth devices',
    category: 'bluetooth',
  },
  'ctrl+shift+b': {
    action: 'LIST_PAIRED_DEVICES',
    description: 'List paired Bluetooth devices',
    category: 'bluetooth',
  },
  
  // Monitoring
  'ctrl+m': {
    action: 'START_MONITORING',
    description: 'Start real-time monitoring',
    category: 'monitoring',
  },
  'ctrl+shift+m': {
    action: 'STOP_MONITORING',
    description: 'Stop real-time monitoring',
    category: 'monitoring',
  },
  
  // Settings
  'ctrl+,': {
    action: 'OPEN_SETTINGS',
    description: 'Open device settings',
    category: 'settings',
  },
  
  // Help and documentation
  'f1': {
    action: 'SHOW_HELP',
    description: 'Show help documentation',
    category: 'help',
  },
};

/**
 * Keyboard shortcut categories for organization
 * @enum {string}
 */
const SHORTCUT_CATEGORIES = {
  CONNECTION: 'connection',
  FILE_OPERATIONS: 'file_operations',
  DEVICE_CONTROL: 'device_control',
  DEVICE_INFO: 'device_info',
  BLUETOOTH: 'bluetooth',
  MONITORING: 'monitoring',
  SETTINGS: 'settings',
  HELP: 'help',
};

/**
 * Function to normalize keyboard shortcut string
 * Converts to lowercase and standardizes format
 * @param {string} shortcutStr - The shortcut string (e.g., 'Ctrl+K', 'ctrl+k')
 * @returns {string} Normalized shortcut string in lowercase
 */
function normalizeShortcut(shortcutStr) {
  return shortcutStr.toLowerCase().trim();
}

/**
 * Parse a keyboard shortcut string into components
 * @param {string} shortcutStr - The shortcut string (e.g., 'ctrl+shift+k')
 * @returns {Object} Object with modifiers array and key
 */
function parseShortcut(shortcutStr) {
  const normalized = normalizeShortcut(shortcutStr);
  const parts = normalized.split('+');
  const key = parts[parts.length - 1];
  const modifiers = parts.slice(0, -1);
  
  return { modifiers, key };
}

/**
 * Get shortcut configuration by action name
 * @param {string} action - The action name (e.g., 'CONNECT_DEVICE')
 * @returns {Object|null} Shortcut configuration or null if not found
 */
function getShortcutByAction(action) {
  for (const [shortcut, config] of Object.entries(DEFAULT_SHORTCUTS)) {
    if (config.action === action) {
      return { shortcut, ...config };
    }
  }
  return null;
}

/**
 * Get all shortcuts in a specific category
 * @param {string} category - The category to filter by
 * @returns {Object} Object with shortcuts and their configs
 */
function getShortcutsByCategory(category) {
  const result = {};
  for (const [shortcut, config] of Object.entries(DEFAULT_SHORTCUTS)) {
    if (config.category === category) {
      result[shortcut] = config;
    }
  }
  return result;
}

/**
 * Check if a given shortcut key combination matches a registered shortcut
 * @param {KeyboardEvent} event - The keyboard event
 * @returns {string|null} The action name if matched, null otherwise
 */
function matchKeyboardEvent(event) {
  const modifiers = [];
  if (event.ctrlKey || event.metaKey) modifiers.push('ctrl');
  if (event.altKey) modifiers.push('alt');
  if (event.shiftKey) modifiers.push('shift');
  
  const key = event.key.toLowerCase();
  const shortcut = [...modifiers, key].join('+');
  
  const config = DEFAULT_SHORTCUTS[normalizeShortcut(shortcut)];
  return config ? config.action : null;
}

/**
 * Create a human-readable description of a keyboard shortcut
 * @param {string} shortcutStr - The shortcut string
 * @returns {string} Human-readable description
 */
function formatShortcut(shortcutStr) {
  const { modifiers, key } = parseShortcut(shortcutStr);
  const parts = [];
  
  modifiers.forEach(mod => {
    parts.push(mod.charAt(0).toUpperCase() + mod.slice(1));
  });
  
  parts.push(key.toUpperCase());
  return parts.join(' + ');
}

// Export all keymaps and utilities
module.exports = {
  MODIFIERS,
  SPECIAL_KEYS,
  DEFAULT_SHORTCUTS,
  SHORTCUT_CATEGORIES,
  normalizeShortcut,
  parseShortcut,
  getShortcutByAction,
  getShortcutsByCategory,
  matchKeyboardEvent,
  formatShortcut,
};
