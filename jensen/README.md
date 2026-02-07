# Jensen Device Communication Library

A modular JavaScript library for communicating with Jensen devices over USB and Bluetooth. Provides a standardized API for device operations, real-time monitoring, file transfers, and Bluetooth management.

## Overview

Jensen is a comprehensive device communication library extracted and refactored from a 731-line minified file. The library is organized into logical, maintainable modules with clear separation of concerns:

- **Constants**: Command definitions, keyboard shortcuts, and status codes
- **Protocol**: Message framing, encoding, and decoding with validation
- **Handlers**: Device-specific response handling and command registration
- **API**: High-level interface for all device operations

## Architecture

```
jensen/
├── api/                      # High-level API layer
│   ├── Jensen.js            # Main device API class
│   ├── Command.js           # Fluent command builder
│   └── Logger.js            # Structured logging utilities
├── constants/               # Configuration and constants
│   ├── commands.js          # Device commands (40+ commands)
│   ├── keymap.js            # Keyboard shortcuts and mappings
│   └── statuses.js          # Status codes and messages
├── handlers/                # Device-specific handlers
│   ├── deviceHandlers.js    # Device info, time, battery, storage
│   ├── fileHandlers.js      # File operations and transfers
│   ├── bluetoothHandlers.js # Bluetooth scanning and management
│   ├── realtimeHandlers.js  # Real-time monitoring and sensors
│   └── index.js             # Handler registry
├── protocol/                # Communication protocol layer
│   ├── message.js           # Protocol message class and buffer management
│   ├── encoder.js           # Binary encoding utilities
│   ├── decoder.js           # Binary decoding with validation
│   └── index.js             # Protocol exports
├── tests/                   # Test suites
│   └── integration.test.js  # Integration tests
├── package.json             # Project metadata
├── .eslintrc.js             # ESLint configuration
└── README.md                # This file
```

## Installation

```bash
npm install jensen
```

## Quick Start

### Basic Usage

```javascript
const { Jensen, Command, Logger } = require('./api');

// Initialize with logging
const device = new Jensen();
const logger = new Logger({ level: 'INFO' });
device.setLogger(logger);

// Connect to device
await device.connect();

// Query device information
const info = await device.getDeviceInfo();
console.log('Device:', info.modelName, info.serialNumber);

// Disconnect
await device.disconnect();
```

### Device Information

```javascript
// Get device info
const info = await device.getDeviceInfo();

// Get battery status
const battery = await device.getBatteryStatus();
console.log(`Battery: ${battery.level}% (${battery.status})`);

// Get storage info
const storage = await device.getStorageInfo();
console.log(`Storage: ${storage.used}/${storage.total} bytes`);

// Set device time
await device.setDeviceTime(new Date());

// Rename device
await device.setDeviceName('My Jensen Device');
```

### File Operations

```javascript
// List files in directory
const files = await device.listFiles('/documents');
console.log('Files:', files.map(f => f.name));

// Request file transfer
const transfer = await device.requestFileTransfer('/documents/file.pdf');

// Get transfer status
const status = await device.getTransferStatus(transfer.transferId);
console.log(`Progress: ${status.bytesTransferred}/${status.totalBytes}`);

// Delete file
await device.deleteFile('/documents/file.pdf');

// Create directory
await device.createDirectory('/documents/subfolder');
```

### Bluetooth Management

```javascript
// Scan for Bluetooth devices
const devices = await device.scanBluetooth(30000); // 30 second scan
console.log('Found devices:', devices.map(d => d.name));

// Pair with device
await device.pairBluetooth('AA:BB:CC:DD:EE:FF');

// Get Bluetooth status
const btStatus = await device.getBluetoothStatus();
console.log('Bluetooth:', btStatus.state, btStatus.discoverable ? 'discoverable' : 'hidden');

// Connect paired device
await device.connectBluetooth('AA:BB:CC:DD:EE:FF');

// Get paired devices
const paired = await device.getPairedDevices();
console.log('Paired:', paired.map(d => d.address));
```

### Real-time Monitoring

```javascript
// Start monitoring with sensor data streaming
await device.startMonitoring({
  enableAccelerometer: true,
  enableGyroscope: true,
  enableMagnetometer: true,
  sampleRate: 100, // Hz
});

// Listen to sensor updates
device.on('sensorData', (data) => {
  console.log('Accelerometer:', data.accel);
  console.log('Gyroscope:', data.gyro);
  console.log('Magnetometer:', data.mag);
});

// Stop monitoring
await device.stopMonitoring();
```

### Command Builder

```javascript
const { Command } = require('./api');

// Build custom commands with fluent interface
const cmd = new Command(0x1001) // QUERY_DEVICE_INFO
  .withEncoding('utf8')
  .withValidation(true);

// Add encoded parameters
cmd.encodeString('parameter1');
cmd.encodeMACAddress('AA:BB:CC:DD:EE:FF');
cmd.encodeBCDDate(new Date());

// Send command
await device.sendCommand(cmd);
```

### Logging

```javascript
const { Logger } = require('./api');

// Configure logging
const logger = new Logger({
  level: 'DEBUG', // DEBUG, INFO, WARN, ERROR
  maxHistory: 1000,
  onError: (entry) => {
    // Custom error handler
    console.error('Device error:', entry.message);
  },
});

// Get log history
const history = logger.getHistory(100); // Last 100 entries
console.log(history);

// Clear logs
logger.clear();
```

## Constants Reference

### Device Commands

Commands are organized by category and accessible via the `commands` module:

```javascript
const { commands } = require('./constants');

// Device info commands
console.log(commands.QUERY_DEVICE_INFO);
console.log(commands.SET_DEVICE_NAME);
console.log(commands.GET_BATTERY_STATUS);

// File operation commands
console.log(commands.LIST_FILES);
console.log(commands.TRANSFER_FILE);
console.log(commands.DELETE_FILE);

// Bluetooth commands
console.log(commands.SCAN_BLUETOOTH);
console.log(commands.PAIR_BLUETOOTH);
console.log(commands.GET_PAIRED_DEVICES);
```

### Status Codes

```javascript
const { statuses } = require('./constants');

// Command execution status
console.log(statuses.SUCCESS);
console.log(statuses.INVALID_COMMAND);
console.log(statuses.DEVICE_BUSY);
console.log(statuses.PERMISSION_DENIED);
```

### Keyboard Mappings

```javascript
const { keymap } = require('./constants');

// Get keyboard shortcuts
console.log(keymap.DEFAULT_SHORTCUTS);
console.log(keymap.MODIFIER_KEYS);
console.log(keymap.SPECIAL_KEYS);
```

## Protocol Details

### Message Format

Messages follow a strict binary protocol:

```
[Header: 0x1234] [Command: 2B] [Sequence: 4B] [Length: 4B] [Body: Variable] [Checksum: 1B]
```

- **Header**: Fixed 0x1234 for message identification
- **Command**: Device command ID (little-endian)
- **Sequence**: Message sequence number (little-endian)
- **Length**: Message body length (little-endian)
- **Body**: Variable-length command-specific data
- **Checksum**: CRC-8 validation

### Encoding Functions

```javascript
const { encoder } = require('./protocol');

// Encode binary data
const mac = encoder.encodeMACAddress('AA:BB:CC:DD:EE:FF');
const date = encoder.encodeBCDDate(new Date());
const value32 = encoder.encode32BitValue(12345);
```

### Decoding Functions

```javascript
const { decoder } = require('./protocol');

// Decode binary data with validation
const mac = decoder.decodeMACAddress(buffer, offset);
const date = decoder.decodeBCDDate(buffer, offset);
const value32 = decoder.decode32BitValue(buffer, offset);
```

## Error Handling

```javascript
const { Jensen } = require('./api');

const device = new Jensen();

try {
  await device.connect();
  const info = await device.getDeviceInfo();
} catch (error) {
  if (error.code === 'DEVICE_NOT_FOUND') {
    console.error('Device not connected');
  } else if (error.code === 'TIMEOUT') {
    console.error('Command timeout');
  } else if (error.code === 'INVALID_RESPONSE') {
    console.error('Device returned invalid response');
  } else {
    console.error('Unknown error:', error.message);
  }
} finally {
  await device.disconnect();
}
```

## Event Handling

```javascript
const device = new Jensen();

// Device lifecycle events
device.on('connected', () => console.log('Device connected'));
device.on('disconnected', () => console.log('Device disconnected'));

// Data events
device.on('sensorData', (data) => console.log('Sensor data:', data));
device.on('fileTransfer', (transfer) => console.log('File transfer:', transfer));
device.on('bluetoothEvent', (event) => console.log('BT event:', event));

// Error events
device.on('error', (error) => console.error('Device error:', error));
device.on('warning', (warning) => console.warn('Device warning:', warning));
```

## Testing

Run the integrated test suite:

```bash
npm test
```

Tests cover:
- Module initialization and configuration
- Protocol encoding/decoding
- Handler registration and execution
- API method functionality
- Error handling and edge cases
- Integration between layers

## Development

### Code Style

The project uses ESLint with a strict configuration. Run the linter:

```bash
npm run lint        # Check code style
npm run lint:fix    # Auto-fix style issues
```

Key style rules:
- 2-space indentation
- Single quotes for strings
- Semicolons required
- camelCase for methods and variables
- UPPERCASE_SNAKE_CASE for constants
- JSDoc comments for all public methods

### Adding New Commands

1. Add command ID and name to [constants/commands.js](constants/commands.js)
2. Implement response handler in appropriate handler module
3. Register handler in [handlers/index.js](handlers/index.js)
4. Add API method to [api/Jensen.js](api/Jensen.js)
5. Add tests to [tests/integration.test.js](tests/integration.test.js)

### Documentation

Generate JSDoc documentation:

```bash
npm run docs
```

Documentation is output to the `docs/` directory.

## API Reference

### Jensen Class

Main device communication API with connection management and device operations.

**Methods:**
- `connect()` - Establish device connection
- `disconnect()` - Close device connection
- `sendCommand(command)` - Send command and receive response
- `getDeviceInfo()` - Query device information
- `setBatteryLevel(level)` - Set battery level
- `getBatteryStatus()` - Get battery status
- `getStorageInfo()` - Query storage information
- `setDeviceTime(date)` - Set device time
- `setDeviceName(name)` - Rename device
- `listFiles(path)` - List files in directory
- `requestFileTransfer(path)` - Request file download
- `getTransferStatus(id)` - Get transfer progress
- `deleteFile(path)` - Delete file
- `createDirectory(path)` - Create directory
- `scanBluetooth(duration)` - Scan for BT devices
- `pairBluetooth(address)` - Pair with BT device
- `getBluetoothStatus()` - Get BT status
- `connectBluetooth(address)` - Connect paired device
- `getPairedDevices()` - List paired devices
- `startMonitoring(options)` - Start real-time monitoring
- `stopMonitoring()` - Stop real-time monitoring
- `setLogger(logger)` - Set logger instance

### Command Class

Fluent builder for device commands with encoding support.

**Methods:**
- `withEncoding(encoding)` - Set string encoding
- `withValidation(enabled)` - Enable response validation
- `encodeString(value)` - Encode UTF-8 string
- `encodeMACAddress(address)` - Encode MAC address
- `encodeBCDDate(date)` - Encode BCD date
- `encode32BitValue(value)` - Encode 32-bit integer
- `encode16BitValue(value)` - Encode 16-bit integer

### Logger Class

Structured logging with history and custom handlers.

**Methods:**
- `debug(message, data)` - Log debug message
- `info(message, data)` - Log info message
- `warn(message, data)` - Log warning message
- `error(message, data)` - Log error message
- `getHistory(limit)` - Get log history
- `clear()` - Clear log history

## Performance Considerations

- Message encoding/decoding is optimized for performance
- Handler registry uses O(1) lookup by command ID
- Message queue provides buffering for high-frequency operations
- Real-time monitoring can handle up to 1000Hz sensor data

## License

MIT

## Contributing

Contributions are welcome. Please ensure:
1. Code passes ESLint validation
2. All tests pass
3. New features include tests and documentation
4. Commit messages are descriptive

## Troubleshooting

### Device Not Found
- Ensure device is connected via USB
- Check device drivers are installed
- Try reconnecting the device

### Timeout Errors
- Increase command timeout if device is slow
- Check device is not busy with another operation
- Verify USB connection quality

### Invalid Response
- Check device firmware version
- Ensure protocol version compatibility
- Inspect logs for encoding/decoding errors

## Support

For issues, questions, or feature requests, please refer to project documentation or contact support.
