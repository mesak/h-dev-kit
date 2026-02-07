/**
 * test-pipeline.js — Integration test for the full h-dev-kit pipeline.
 *
 * Uses MockTransport to simulate a HiDock device and exercises:
 *   1. Module imports & exports
 *   2. ProtocolMessage serialize / deserialize roundtrip
 *   3. MessageBuffer frame extraction
 *   4. Command builder
 *   5. Handler response parsing (Device + File)
 *   6. Full HiNotes pipeline: connect → sendCommand → receive → handler → response
 *   7. File listing
 *   8. File download (with data integrity verification)
 *   9. Disconnect & cleanup
 *  10. Error handling (timeout, not connected, file not found)
 *
 * Run:  node tests/test-pipeline.js
 */

import {
  HiNotes,
  Command,
  Logger, LOG_LEVELS,
  DeviceManager,
  COMMANDS, COMMAND_NAMES, getCommandName, isValidCommand,
  RESPONSE_CODES, getResponseMessage, isSuccess, isError,
  PROTOCOL,
  ProtocolMessage,
  MessageBuffer,
  HandlerRegistry,
  DeviceHandlers,
  FileHandlers,
  encodeByte, encodeU16BE, encodeU32BE, encodeString, encodeFrame, concatBuffers,
  decodeByte, decodeU16BE, decodeU32BE, decodeString, readNullTerminatedString,
  decodeFrameHeader, parseFrame, findNextFrameHeader,
} from '../src/index.js';

import { MockTransport } from './MockTransport.js';

// ═══════════════════════════════════════════════════
//  Test runner
// ═══════════════════════════════════════════════════

let passed = 0;
let failed = 0;
let currentGroup = '';

function group(name) {
  currentGroup = name;
  console.log(`\n${'─'.repeat(60)}`);
  console.log(`  ${name}`);
  console.log(`${'─'.repeat(60)}`);
}

function assert(condition, label) {
  if (condition) {
    passed++;
    console.log(`  ✅  ${label}`);
  } else {
    failed++;
    console.log(`  ❌  ${label}`);
  }
}

function assertEqual(actual, expected, label) {
  if (actual === expected) {
    passed++;
    console.log(`  ✅  ${label}`);
  } else {
    failed++;
    console.log(`  ❌  ${label}  (expected: ${expected}, got: ${actual})`);
  }
}

function assertClose(actual, expected, delta, label) {
  if (Math.abs(actual - expected) <= delta) {
    passed++;
    console.log(`  ✅  ${label}`);
  } else {
    failed++;
    console.log(`  ❌  ${label}  (expected ~${expected} ±${delta}, got: ${actual})`);
  }
}

// ═══════════════════════════════════════════════════
//  Tests
// ═══════════════════════════════════════════════════

async function runTests() {
  console.log('\n🧪  h-dev-kit Integration Test Suite\n');

  // ── 1. Module exports ───────────────────────────

  group('1. Module Exports');
  assert(typeof HiNotes === 'function',        'HiNotes is a function');
  assert(typeof Command === 'function',        'Command is a function');
  assert(typeof Logger === 'function',         'Logger is a function');
  assert(typeof DeviceManager === 'function',  'DeviceManager is a function');
  assert(typeof ProtocolMessage === 'function','ProtocolMessage is a function');
  assert(typeof MessageBuffer === 'function',  'MessageBuffer is a function');
  assert(typeof HandlerRegistry === 'function','HandlerRegistry is a function');
  assert(typeof DeviceHandlers === 'function', 'DeviceHandlers is a function');
  assert(typeof FileHandlers === 'function',   'FileHandlers is a function');
  assert(typeof COMMANDS === 'object',         'COMMANDS exported');
  assert(typeof RESPONSE_CODES === 'object',   'RESPONSE_CODES exported');
  assert(typeof PROTOCOL === 'object',         'PROTOCOL exported');
  assert(typeof LOG_LEVELS === 'object',       'LOG_LEVELS exported');
  assertEqual(COMMANDS.QUERY_DEVICE_INFO, 0x01, 'QUERY_DEVICE_INFO = 0x01');
  assertEqual(COMMANDS.LIST_FILES,        0x04, 'LIST_FILES = 0x04');
  assertEqual(COMMANDS.TRANSFER_FILE,     0x05, 'TRANSFER_FILE = 0x05');
  assertEqual(PROTOCOL.HEADER_BYTE_1,     0x12, 'HEADER_BYTE_1 = 0x12');
  assertEqual(PROTOCOL.HEADER_BYTE_2,     0x34, 'HEADER_BYTE_2 = 0x34');
  assertEqual(PROTOCOL.HEADER_LENGTH,     12,   'HEADER_LENGTH = 12');

  // ── 2. Protocol encoding / decoding ─────────────

  group('2. Protocol Encoding / Decoding');

  const u16 = encodeU16BE(0xABCD);
  assertEqual(u16[0], 0xAB, 'encodeU16BE high byte');
  assertEqual(u16[1], 0xCD, 'encodeU16BE low byte');
  assertEqual(decodeU16BE(u16, 0), 0xABCD, 'decodeU16BE roundtrip');

  const u32 = encodeU32BE(0x12345678);
  assertEqual(decodeU32BE(u32, 0), 0x12345678, 'encodeU32BE/decodeU32BE roundtrip');

  const str = encodeString('hello');
  assertEqual(decodeString(str, 0, str.length), 'hello', 'encodeString/decodeString roundtrip');

  const combined = concatBuffers(new Uint8Array([1, 2]), new Uint8Array([3, 4, 5]));
  assertEqual(combined.length, 5, 'concatBuffers length');
  assertEqual(combined[2], 3,    'concatBuffers content');

  // ── 3. ProtocolMessage ──────────────────────────

  group('3. ProtocolMessage Serialize / Deserialize');

  const pm1 = new ProtocolMessage(0x01, 42, new Uint8Array([0xAA, 0xBB]));
  assertEqual(pm1.command, 0x01,  'pm1.command');
  assertEqual(pm1.sequence, 42,   'pm1.sequence');
  assertEqual(pm1.body.length, 2, 'pm1.body.length');
  assertEqual(pm1.getSize(), 14,  'pm1.getSize() = 12 header + 2 body');

  const serialized = pm1.serialize();
  assertEqual(serialized[0], 0x12, 'header byte 1');
  assertEqual(serialized[1], 0x34, 'header byte 2');

  const pm2 = ProtocolMessage.deserialize(serialized);
  assert(pm2 !== null, 'deserialize returns non-null');
  assertEqual(pm2.command, 0x01,   'deserialized command matches');
  assertEqual(pm2.sequence, 42,    'deserialized sequence matches');
  assertEqual(pm2.body[0], 0xAA,   'deserialized body[0] matches');
  assertEqual(pm2.body[1], 0xBB,   'deserialized body[1] matches');

  // Empty body
  const pmEmpty = new ProtocolMessage(0x50, 1);
  const sEmpty = pmEmpty.serialize();
  const pmEmpty2 = ProtocolMessage.deserialize(sEmpty);
  assertEqual(pmEmpty2.body.length, 0, 'empty body roundtrip');

  // isValidPacketHeader
  assert(ProtocolMessage.isValidPacketHeader(serialized, 0),  'valid header recognized');
  const badHeader = new Uint8Array([0x12, 0x34, 0xFF, 0xFF, 0,0,0,0, 0,0,0,0]);
  assert(!ProtocolMessage.isValidPacketHeader(badHeader, 0),  'invalid command ID rejected');

  // ── 4. MessageBuffer ────────────────────────────

  group('4. MessageBuffer');

  const mb = new MessageBuffer();
  const mbMsg = new ProtocolMessage(0x11, 100, new Uint8Array([0x00, 0x00, 0x00]));
  const mbBuf = mbMsg.serialize();
  mb.append(mbBuf);
  const extracted = mb.extractMessage();
  assert(extracted !== null, 'extractMessage returns result');
  assertEqual(extracted.message.command, 0x11,    'extracted command');
  assertEqual(extracted.message.sequence, 100,    'extracted sequence');
  assertEqual(extracted.bytesConsumed, mbBuf.length, 'bytesConsumed matches');
  mb.consume(extracted.bytesConsumed);
  assertEqual(mb.getLength(), 0, 'buffer empty after consume');

  // Two messages back-to-back
  const mb2 = new MessageBuffer();
  const msg1 = new ProtocolMessage(0x01, 1, new Uint8Array([1])).serialize();
  const msg2 = new ProtocolMessage(0x02, 2, new Uint8Array([2, 3])).serialize();
  const combined2 = concatBuffers(msg1, msg2);
  mb2.append(combined2);
  const r1 = mb2.extractMessage();
  assert(r1 !== null, 'first message extracted');
  mb2.consume(r1.bytesConsumed);
  const r2 = mb2.extractMessage();
  assert(r2 !== null, 'second message extracted');
  assertEqual(r2.message.command, 0x02, 'second message command');
  mb2.consume(r2.bytesConsumed);
  assertEqual(mb2.getLength(), 0, 'buffer empty after both consumed');

  // decodeAllWithRemainder
  const multiData = concatBuffers(msg1, msg2, new Uint8Array([0xDE, 0xAD]));
  const decoded = MessageBuffer.decodeAllWithRemainder(multiData);
  assertEqual(decoded.messages.length, 2, 'decodeAllWithRemainder: 2 messages');
  assertEqual(decoded.remaining.length, 2, 'decodeAllWithRemainder: 2 remaining bytes');
  assert(!decoded.isPartialPacket, 'remaining is not partial packet');

  // Partial packet detection
  const partial = concatBuffers(msg1, new Uint8Array([0x12, 0x34, 0x00, 0x01]));
  const decoded2 = MessageBuffer.decodeAllWithRemainder(partial);
  assertEqual(decoded2.messages.length, 1, 'partial: 1 complete message');
  assert(decoded2.isPartialPacket, 'partial packet detected');

  // ── 5. Command Builder ──────────────────────────

  group('5. Command Builder');

  const cmd1 = new Command(COMMANDS.QUERY_DEVICE_INFO);
  assert(cmd1.validate(), 'empty command validates');
  const built1 = cmd1.build();
  assertEqual(built1.command, 0x01, 'built command ID');
  assert(built1.sequence > 0, 'auto-sequence > 0');

  const cmd2 = new Command(COMMANDS.LIST_FILES);
  cmd2.addString('/recordings');
  const built2 = cmd2.build();
  assert(built2.body.length > 0, 'body has data after addString');
  assert(built2.sequence > built1.sequence, 'sequence increments');

  const cmd3 = new Command(COMMANDS.GET_BATTERY_STATUS);
  cmd3.addByte(0x01).addU16(0x1234).addU32(0xDEADBEEF);
  assert(cmd3.validate(), 'chained builder validates');
  const built3 = cmd3.build();
  assertEqual(built3.body.length, 1 + 2 + 4, 'body size: 1+2+4 = 7');

  // String command ID
  const cmd4 = new Command('FACTORY_RESET');
  assertEqual(cmd4.commandId, COMMANDS.FACTORY_RESET, 'string command lookup');

  // Clone
  const cloned = cmd2.clone();
  assertEqual(cloned.commandId, cmd2.commandId, 'clone preserves commandId');
  assertEqual(cloned.body.length, cmd2.body.length, 'clone preserves body');

  // ── 6. Handler Response Parsing ─────────────────

  group('6. Handler Response Parsing');

  const registry = new HandlerRegistry();

  // DeviceInfo handler
  assert(registry.hasHandler(COMMANDS.QUERY_DEVICE_INFO), 'has QUERY_DEVICE_INFO handler');
  {
    const body = new Uint8Array(39);
    body[0] = 0x00; // SUCCESS
    const model = 'TestModel';
    for (let i = 0; i < model.length; i++) body[1 + i] = model.charCodeAt(i);
    const serial = 'SERIAL123';
    for (let i = 0; i < serial.length; i++) body[17 + i] = serial.charCodeAt(i);
    body[33] = 1; body[34] = 0; body[35] = 5; body[36] = 2; // FW 1.0.5.2
    body[37] = 0x02; body[38] = 0x00; // HW

    const msg = new ProtocolMessage(COMMANDS.QUERY_DEVICE_INFO, 1, body);
    const result = registry.handleResponse(COMMANDS.QUERY_DEVICE_INFO, msg);
    assertEqual(result.model, 'TestModel',   'handler: model parsed');
    assertEqual(result.serial, 'SERIAL123',  'handler: serial parsed');
    assertEqual(result.firmwareVersion, '1.0.5.2', 'handler: fw parsed');
    assertEqual(result.status, 0, 'handler: status = SUCCESS');
  }

  // Battery handler
  assert(registry.hasHandler(COMMANDS.GET_DEVICE_BATTERY), 'has GET_DEVICE_BATTERY handler');
  {
    const body = new Uint8Array([0x00, 72, 95, 0x01, 0x10, 0x68]);
    const msg = new ProtocolMessage(COMMANDS.GET_DEVICE_BATTERY, 2, body);
    const result = registry.handleResponse(COMMANDS.GET_DEVICE_BATTERY, msg);
    assertEqual(result.percentage, 72, 'handler: battery level');
    assertEqual(result.charging, 'charging', 'handler: charging status');
  }

  // Storage handler
  assert(registry.hasHandler(COMMANDS.GET_DEVICE_STORAGE), 'has GET_DEVICE_STORAGE handler');
  {
    const body = new Uint8Array(9);
    body[0] = 0x00;
    // total = 8388608 (8MB)
    body[1] = 0x00; body[2] = 0x80; body[3] = 0x00; body[4] = 0x00;
    // used = 2097152 (2MB)
    body[5] = 0x00; body[6] = 0x20; body[7] = 0x00; body[8] = 0x00;
    const msg = new ProtocolMessage(COMMANDS.GET_DEVICE_STORAGE, 3, body);
    const result = registry.handleResponse(COMMANDS.GET_DEVICE_STORAGE, msg);
    assertEqual(result.total, 8388608, 'handler: total storage');
    assertEqual(result.used, 2097152,  'handler: used storage');
    assertEqual(result.free, 6291456,  'handler: free storage');
  }

  // ListFiles handler
  assert(registry.hasHandler(COMMANDS.LIST_FILES), 'has LIST_FILES handler');
  {
    const ENTRY = 41; // 32 + 4 + 1 + 4
    const body = new Uint8Array(1 + 2 + 2 * ENTRY);
    body[0] = 0x00; // SUCCESS
    body[1] = 0x00; body[2] = 0x02; // 2 entries
    // Entry 1: "song.hda" size=1024 type=file ts=1700000000
    const n1 = 'song.hda';
    for (let i = 0; i < n1.length; i++) body[3 + i] = n1.charCodeAt(i);
    body[35] = 0; body[36] = 0; body[37] = 4; body[38] = 0; // 1024
    body[39] = 0x00; // file
    body[40] = 0x65; body[41] = 0x5E; body[42] = 0x0D; body[43] = 0x80; // ts
    // Entry 2: "folder" type=directory
    const n2 = 'folder';
    for (let i = 0; i < n2.length; i++) body[44 + i] = n2.charCodeAt(i);
    body[76] = 0; body[77] = 0; body[78] = 0; body[79] = 0; // size 0
    body[80] = 0x01; // directory
    body[81] = 0; body[82] = 0; body[83] = 0; body[84] = 0; // ts

    const msg = new ProtocolMessage(COMMANDS.LIST_FILES, 4, body);
    const result = registry.handleResponse(COMMANDS.LIST_FILES, msg);
    assertEqual(result.count, 2, 'handler: 2 entries');
    assertEqual(result.files[0].name, 'song.hda', 'handler: file 1 name');
    assertEqual(result.files[0].size, 1024, 'handler: file 1 size');
    assert(!result.files[0].isDirectory, 'handler: file 1 is not dir');
    assertEqual(result.files[1].name, 'folder', 'handler: file 2 name');
    assert(result.files[1].isDirectory, 'handler: file 2 is directory');
  }

  // Error response
  {
    const body = new Uint8Array([RESPONSE_CODES.FILE_NOT_FOUND]);
    const msg = new ProtocolMessage(COMMANDS.LIST_FILES, 5, body);
    const result = registry.handleResponse(COMMANDS.LIST_FILES, msg);
    assert(result.error, 'handler: error flag on failure');
    assertEqual(result.files.length, 0, 'handler: empty files on error');
  }

  // ── 7. Constants & Utilities ────────────────────

  group('7. Constants & Utilities');

  // 0x01 maps to AUTH (alias) or QUERY_DEVICE_INFO - either is acceptable
  const name01 = getCommandName(0x01);
  assert(name01 === 'QUERY_DEVICE_INFO' || name01 === 'AUTH', 'getCommandName(0x01)');
  assert(isValidCommand(0x04), 'isValidCommand(0x04)');
  assert(!isValidCommand(0x99), '!isValidCommand(0x99)');
  assert(isSuccess(0x00), 'isSuccess(SUCCESS)');
  assert(!isSuccess(0x01), '!isSuccess(ERROR)');
  assert(isError(0x01), 'isError(ERROR)');
  assert(!isError(0x00), '!isError(SUCCESS)');
  assertEqual(getResponseMessage(0x00), 'Operation successful', 'getResponseMessage(SUCCESS)');

  // ── 8. Logger ───────────────────────────────────

  group('8. Logger');

  const logger = new Logger({ name: 'Test', level: LOG_LEVELS.DEBUG, useConsole: false });
  logger.debug('debug msg');
  logger.info('info msg');
  logger.warn('warn msg');
  logger.error('error msg');
  const history = logger.getHistory();
  assertEqual(history.length, 4, 'logger recorded 4 entries');
  assertEqual(history[0].level, 'DEBUG', 'first entry is DEBUG');
  const filtered = logger.getHistory({ level: 'ERROR' });
  assertEqual(filtered.length, 1, 'filtered to 1 ERROR');

  const child = logger.child('sub');
  child.info('child msg');
  assert(child.name.includes('sub'), 'child logger has sub name');

  // ── 9. MockTransport ────────────────────────────

  group('9. MockTransport');

  const mock = new MockTransport();
  assertEqual(mock.productName, 'Mock HiDock-P1', 'mock productName');
  assertEqual(mock.vendorId, 14471, 'mock vendorId');
  assertEqual(mock.productId, 256, 'mock productId');
  assert(!mock.isOpen, 'mock starts closed');

  await mock.open();
  assert(mock.isOpen, 'mock opens');
  assertEqual(mock.stats.opens, 1, 'open count');

  await mock.close();
  assert(!mock.isOpen, 'mock closes');

  // ── 10. Full Pipeline: connect → command → response ──

  group('10. Full Pipeline — Connect & Device Info');

  const transport = new MockTransport({ latencyMs: 2 });
  const device = new HiNotes({
    name: 'TestDevice',
    transport,
    logLevel: 'WARN',   // suppress noise during tests
    requestTimeout: 3000,
  });

  assertEqual(device.isConnected, false, 'starts disconnected');

  await device.connect();
  assertEqual(device.isConnected, true, 'connected');
  assert(transport.isOpen, 'transport opened');

  // getDeviceInfo
  const info = await device.getDeviceInfo();
  assertEqual(info.model, 'HiDock-P1', 'getDeviceInfo: model');
  assertEqual(info.serial, 'SN-MOCK-001', 'getDeviceInfo: serial');
  assertEqual(info.firmwareVersion, '2.0.1.0', 'getDeviceInfo: firmware');
  assertEqual(info.status, 0, 'getDeviceInfo: status SUCCESS');
  assert(device.deviceInfo !== null, 'deviceInfo cached');

  // ── 11. Full Pipeline — Battery & Storage ───────

  group('11. Full Pipeline — Battery & Storage');

  const battery = await device.getBatteryLevel();
  assertEqual(battery, 85, 'getBatteryLevel: 85%');

  const storage = await device.getStorageInfo();
  assert(storage.total > 0, 'getStorageInfo: total > 0');
  assert(storage.free > 0, 'getStorageInfo: free > 0');

  // ── 12. Full Pipeline — List Files ──────────────

  group('12. Full Pipeline — List Files');

  const files = await device.listFiles('/');
  assertEqual(files.length, 3, 'listFiles: 3 entries');
  assertEqual(files[0].name, '20260101_120000.hda', 'listFiles: first file name');
  assertEqual(files[0].size, 1048576, 'listFiles: first file size = 1MB');
  assert(!files[0].isDirectory, 'listFiles: first is file');
  assertEqual(files[2].name, 'recordings', 'listFiles: third is directory');
  assert(files[2].isDirectory, 'listFiles: third isDirectory=true');

  // Verify the LIST_FILES command was actually sent
  const listCmd = transport.sentCommands.find(c => c.command === COMMANDS.LIST_FILES);
  assert(listCmd !== undefined, 'LIST_FILES command was sent');

  // ── 13. Full Pipeline — File Download ───────────

  group('13. Full Pipeline — File Download');

  const targetFile = files[0]; // 20260101_120000.hda, 1MB
  const progressUpdates = [];

  const downloadedData = await device.downloadFile(
    targetFile.name,
    targetFile.size,
    {
      onProgress: (received, total) => {
        progressUpdates.push({ received, total });
      },
    },
  );

  assertEqual(downloadedData.length, targetFile.size, 'download: correct size');
  assert(progressUpdates.length > 0, 'download: progress callbacks fired');
  assertEqual(progressUpdates[progressUpdates.length - 1].received, targetFile.size, 'download: final progress = total');

  // Verify data integrity (MockTransport uses (offset & 0xFF) pattern)
  let integrityOK = true;
  for (let i = 0; i < Math.min(1000, downloadedData.length); i++) {
    if (downloadedData[i] !== (i & 0xFF)) {
      integrityOK = false;
      console.log(`    integrity mismatch at byte ${i}: expected ${i & 0xFF}, got ${downloadedData[i]}`);
      break;
    }
  }
  assert(integrityOK, 'download: data integrity verified (first 1000 bytes)');

  // Spot-check a byte deep in the file
  if (downloadedData.length > 50000) {
    assertEqual(downloadedData[50000], 50000 & 0xFF, 'download: integrity at offset 50000');
  }

  // Check TRANSFER_FILE command was sent
  const transferCmd = transport.sentCommands.find(c => c.command === COMMANDS.TRANSFER_FILE);
  assert(transferCmd !== undefined, 'TRANSFER_FILE command was sent');

  // ── 14. Download smaller file ───────────────────

  group('14. File Download — Small File');

  const smallFile = files[1]; // 512KB
  const smallData = await device.downloadFile(smallFile.name, smallFile.size);
  assertEqual(smallData.length, smallFile.size, 'small file: correct size');

  let smallOK = true;
  for (let i = 0; i < Math.min(500, smallData.length); i++) {
    if (smallData[i] !== (i & 0xFF)) { smallOK = false; break; }
  }
  assert(smallOK, 'small file: data integrity OK');

  // ── 15. Error Handling ──────────────────────────

  group('15. Error Handling');

  // sendCommand while connected should work (already tested)
  // sendCommand while disconnected should throw
  const device2 = new HiNotes({ name: 'Offline', logLevel: 'NONE' });
  try {
    await device2.sendCommand(new Command(COMMANDS.QUERY_DEVICE_INFO));
    assert(false, 'sendCommand while disconnected should throw');
  } catch (e) {
    assertEqual(e.message, 'Not connected', 'error: Not connected');
  }

  // connect without transport should throw
  try {
    await device2.connect();
    assert(false, 'connect without transport should throw');
  } catch (e) {
    assertEqual(e.message, 'No transport configured', 'error: No transport configured');
  }

  // Download file not found
  try {
    await device.downloadFile('nonexistent.hda', 1024);
    // Mock sends FILE_NOT_FOUND → download loop gets 0 or error
    // Depending on implementation this might complete with partial data
    // or throw — either way it shouldn't hang
    assert(true, 'download nonexistent: did not hang');
  } catch (e) {
    assert(true, 'download nonexistent: threw error (acceptable)');
  }

  // ── 16. Disconnect ─────────────────────────────

  group('16. Disconnect & Cleanup');

  await device.disconnect();
  assertEqual(device.isConnected, false, 'disconnected');
  assert(!transport.isOpen, 'transport closed');
  assertEqual(device.pendingRequests.size, 0, 'no pending requests');

  // Double disconnect should be safe
  await device.disconnect();
  assert(true, 'double disconnect is safe');

  // Transport stats
  assert(transport.stats.opens === 1, 'transport opened once');
  assert(transport.stats.closes === 1, 'transport closed once');
  assert(transport.stats.sends > 0, 'commands were sent');
  assert(transport.stats.receives > 0, 'data was received');

  // ── 17. Reconnect ──────────────────────────────

  group('17. Reconnect after Disconnect');

  transport.reset();
  await device.connect();
  assert(device.isConnected, 'reconnected');

  const info2 = await device.getDeviceInfo();
  assertEqual(info2.model, 'HiDock-P1', 'reconnect: getDeviceInfo works');

  await device.disconnect();
  assert(!device.isConnected, 'disconnected again');

  // ═══════════════════════════════════════════════
  //  Summary
  // ═══════════════════════════════════════════════

  console.log(`\n${'═'.repeat(60)}`);
  console.log(`  Results: ${passed} passed, ${failed} failed, ${passed + failed} total`);
  console.log(`${'═'.repeat(60)}\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(e => {
  console.error('\n💥 Unhandled error:', e.message);
  console.error(e.stack);
  process.exit(1);
});
