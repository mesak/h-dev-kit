# H-Dev-Kit

A JavaScript library for connecting to Actions Micro chipset based recording devices via WebUSB.
This SDK is designed to communicate with HiDock and other compatible audio recording hardware.

## Features

- 🔌 **WebUSB Integration** - Direct USB communication with devices
- 📁 **File Management** - List and download recordings from device
- 🌊 **Streaming Downloads** - Memory-efficient large file downloads
- 📝 **TypeScript Support** - Full type definitions included
- 🧩 **Modular Architecture** - Import only what you need

## Supported Devices

This SDK supports devices based on the Actions Micro chipset, including:

- **HiDock**
  - HiDock H1
  - HiDock P1/P1 Pro
- **Generic Actions Micro Devices**
  - Various voice recorders using the Actions Micro platform (VID: 0x10D6)

## Installation

### NPM (Recommended)

If the package is published to NPM:
```bash
npm install h-dev-kit
```

### Git Repository (Direct Installation)

You can install directly from the GitHub repository if it's not available on NPM:

```bash
npm install git+https://github.com/mesak/h-dev-kit.git
```

## Quick Start

```javascript
import { DeviceManager } from 'h-dev-kit';

async function main() {
    const manager = new DeviceManager();
    
    // Request device (opens browser USB picker)
    const device = await manager.requestDevice();
    
    // Get file list
    const files = await device.getFileList();
    console.log('Files on device:', files);
    
    // Download a file
    for (const file of files) {
        const data = await device.downloadFile(file.name, file.size, {
            onProgress: (received, total) => {
                console.log(`${(received / total * 100).toFixed(1)}%`);
            }
        });
        
        // Do something with the data...
    }
}
```

## API Reference

### DeviceManager

Manages device connections and provides discovery functionality.

```javascript
const manager = new DeviceManager({
    autoConnect: true,  // Auto-connect when device is plugged in
    logger: customLogger
});

// Request device from user
const device = await manager.requestDevice();

// Connect to previously paired devices
const devices = await manager.connectPairedDevices();

// Event handling
manager.onConnect((device) => console.log('Connected:', device));
manager.onDisconnect((device) => console.log('Disconnected:', device));
```

### HiDockDevice

Represents a connected HiDock device.

```javascript
// Connection
await device.connect();
await device.disconnect();

// Device info
const info = await device.getDeviceInfo();

// File operations
const files = await device.getFileList();
const data = await device.downloadFile(filename, size);

// Streaming download (for large files)
const writable = await fileHandle.createWritable();
await device.streamDownload(filename, size, writable);
```

### FileListParser

Utility for parsing file list data.

```javascript
import { FileListParser } from 'h-dev-kit';

const files = FileListParser.parse(rawData);
const formattedSize = FileListParser.formatSize(123456); // "120.56 KB"
```

## Browser Compatibility

WebUSB is supported in:
- Chrome 61+
- Edge 79+
- Opera 48+

Note: Safari and Firefox do not support WebUSB.

## License

MIT
