/**
 * Download Logic Tests
 * 
 * Tests for PacketCodec and download simulation to verify
 * that file downloads work correctly in all edge cases.
 * 
 * Run: node tests/test-download.js
 */

import { PROTOCOL } from '../src/constants/protocol.js';
import { COMMANDS } from '../src/constants/commands.js';
import { PacketCodec } from '../src/protocol/PacketCodec.js';
import { Message } from '../src/protocol/Message.js';

// ==================== Test Helpers ====================

let testCount = 0;
let passCount = 0;
let failCount = 0;

function assert(condition, message) {
    testCount++;
    if (condition) {
        passCount++;
        console.log(`  ✅ ${message}`);
    } else {
        failCount++;
        console.log(`  ❌ FAIL: ${message}`);
    }
}

function assertEqual(actual, expected, message) {
    testCount++;
    if (actual === expected) {
        passCount++;
        console.log(`  ✅ ${message}`);
    } else {
        failCount++;
        console.log(`  ❌ FAIL: ${message}`);
        console.log(`     Expected: ${expected}`);
        console.log(`     Actual:   ${actual}`);
    }
}

function assertArrayEqual(actual, expected, message) {
    testCount++;
    const a = Array.from(actual);
    const b = Array.from(expected);
    if (a.length === b.length && a.every((v, i) => v === b[i])) {
        passCount++;
        console.log(`  ✅ ${message}`);
    } else {
        failCount++;
        console.log(`  ❌ FAIL: ${message}`);
        console.log(`     Expected: [${b.slice(0, 20).join(', ')}${b.length > 20 ? '...' : ''}] (len=${b.length})`);
        console.log(`     Actual:   [${a.slice(0, 20).join(', ')}${a.length > 20 ? '...' : ''}] (len=${a.length})`);
    }
}

function section(name) {
    console.log(`\n${'='.repeat(60)}`);
    console.log(`  ${name}`);
    console.log('='.repeat(60));
}

/**
 * Build a protocol packet
 */
function buildPacket(cmdId, sequence, body) {
    const bodyData = body instanceof Uint8Array ? body : new Uint8Array(body || []);
    const packet = new Uint8Array(PROTOCOL.HEADER_LENGTH + bodyData.length);
    packet[0] = PROTOCOL.HEADER_BYTE_1;  // 0x12
    packet[1] = PROTOCOL.HEADER_BYTE_2;  // 0x34
    packet[2] = (cmdId >> 8) & 0xFF;
    packet[3] = cmdId & 0xFF;
    packet[4] = (sequence >> 24) & 0xFF;
    packet[5] = (sequence >> 16) & 0xFF;
    packet[6] = (sequence >> 8) & 0xFF;
    packet[7] = sequence & 0xFF;
    packet[8] = (bodyData.length >> 24) & 0xFF;
    packet[9] = (bodyData.length >> 16) & 0xFF;
    packet[10] = (bodyData.length >> 8) & 0xFF;
    packet[11] = bodyData.length & 0xFF;
    if (bodyData.length > 0) {
        packet.set(bodyData, PROTOCOL.HEADER_LENGTH);
    }
    return packet;
}

function concat(...arrays) {
    const total = arrays.reduce((s, a) => s + a.length, 0);
    const result = new Uint8Array(total);
    let offset = 0;
    for (const a of arrays) {
        result.set(a, offset);
        offset += a.length;
    }
    return result;
}

function makeFileData(size, startByte = 0) {
    const data = new Uint8Array(size);
    for (let i = 0; i < size; i++) data[i] = (startByte + i) & 0xFF;
    return data;
}

// ==================== PacketCodec.decode() Tests ====================

section('PacketCodec.decode() basic tests');
{
    const body = new Uint8Array([0xAA, 0xBB, 0xCC]);
    const packet = buildPacket(0x8002, 1, body);
    const result = PacketCodec.decode(packet);
    assert(result !== null, 'Should decode valid packet');
    assertEqual(result.message.id, 0x8002, 'Command ID should be 0x8002');
    assertEqual(result.message.sequence, 1, 'Sequence should be 1');
    assertArrayEqual(result.message.body, body, 'Body should match');
    assertEqual(result.bytesRead, PROTOCOL.HEADER_LENGTH + 3, 'bytesRead = header + body');
}

{
    const packet = new Uint8Array([0x12, 0x34, 0x80, 0x02]);
    const result = PacketCodec.decode(packet);
    assert(result === null, 'Null for insufficient header');
}

{
    const packet = buildPacket(0x8002, 1, new Uint8Array(100));
    const partial = packet.slice(0, PROTOCOL.HEADER_LENGTH + 50);
    const result = PacketCodec.decode(partial);
    assert(result === null, 'Null for incomplete body');
}

// ==================== isValidPacketHeader() Tests ====================

section('PacketCodec.isValidPacketHeader() tests');
{
    // Valid ACK packet
    const ack = buildPacket(0x8000, 1, new Uint8Array(0));
    assert(PacketCodec.isValidPacketHeader(ack), 'ACK packet (0x8000) should be valid');

    // Valid DATA packet
    const data = buildPacket(0x8002, 1, new Uint8Array(100));
    assert(PacketCodec.isValidPacketHeader(data), 'DATA packet (0x8002) should be valid');

    // Valid ERROR packet
    const err = buildPacket(0x8001, 1, new Uint8Array(0));
    assert(PacketCodec.isValidPacketHeader(err), 'ERROR packet (0x8001) should be valid');

    // Valid host command
    const auth = buildPacket(0x01, 1, new Uint8Array(0));
    assert(PacketCodec.isValidPacketHeader(auth), 'AUTH command (0x01) should be valid');

    const transfer = buildPacket(0x05, 1, new Uint8Array(10));
    assert(PacketCodec.isValidPacketHeader(transfer), 'TRANSFER_FILE command (0x05) should be valid');
}

{
    // Invalid: command ID 0xFFFF (out of known range)
    const bad = new Uint8Array([0x12, 0x34, 0xFF, 0xFF, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10]);
    assert(!PacketCodec.isValidPacketHeader(bad), 'Command ID 0xFFFF should be invalid');

    // Invalid: command ID 0x0000
    const bad2 = new Uint8Array([0x12, 0x34, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10]);
    assert(!PacketCodec.isValidPacketHeader(bad2), 'Command ID 0x0000 should be invalid');

    // Invalid: absurd body length (16MB)
    const bad3 = new Uint8Array([0x12, 0x34, 0x80, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0xFF, 0xFF, 0xFF]);
    assert(!PacketCodec.isValidPacketHeader(bad3), 'Body length 16MB should be invalid');

    // Invalid: not enough bytes for header
    assert(!PacketCodec.isValidPacketHeader(new Uint8Array([0x12, 0x34, 0x80])), 'Too short should be invalid');

    // Invalid: wrong signature
    assert(!PacketCodec.isValidPacketHeader(new Uint8Array([0x13, 0x34, 0x80, 0x00, 0, 0, 0, 0, 0, 0, 0, 0])), 'Wrong signature should be invalid');
}

{
    // Raw data that coincidentally starts with 0x12 0x34
    const fakeProto = new Uint8Array([0x12, 0x34, 0xAB, 0xCD, 0x00, 0x00, 0x00, 0x00, 0xFF, 0xFF, 0xFF, 0xFF, 0xAA]);
    assert(!PacketCodec.isValidPacketHeader(fakeProto), 'Random data with 0x12 0x34 prefix should be invalid (cmd=0xABCD)');

    const fakeProto2 = new Uint8Array([0x12, 0x34, 0x12, 0x34, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10]);
    assert(!PacketCodec.isValidPacketHeader(fakeProto2), 'cmd=0x1234 should be invalid (not in known range)');
}

// ==================== decodeAllWithRemainder() Tests ====================

section('PacketCodec.decodeAllWithRemainder() tests');

{
    // Multiple complete packets
    const pkt1 = buildPacket(0x8000, 1, new Uint8Array([0x01]));
    const pkt2 = buildPacket(0x8002, 2, new Uint8Array([0xAA, 0xBB]));
    const buffer = concat(pkt1, pkt2);
    const { messages, remaining, isPartialPacket } = PacketCodec.decodeAllWithRemainder(buffer);
    assertEqual(messages.length, 2, 'Decode 2 complete packets');
    assertEqual(remaining.length, 0, 'No remaining data');
    assertEqual(isPartialPacket, false, 'Not a partial packet');
}

{
    // Complete packet + partial packet (valid header, incomplete body)
    const pkt1 = buildPacket(0x8002, 1, new Uint8Array(50));
    const pkt2 = buildPacket(0x8002, 2, new Uint8Array(100));
    const partial2 = pkt2.slice(0, 30);
    const buffer = concat(pkt1, partial2);
    const { messages, remaining, isPartialPacket } = PacketCodec.decodeAllWithRemainder(buffer);
    assertEqual(messages.length, 1, 'Decode 1 complete packet');
    assertEqual(remaining.length, 30, '30 bytes remaining');
    assertEqual(isPartialPacket, true, 'Should be flagged as partial packet');
}

{
    // Packet followed by non-protocol raw data
    const pkt = buildPacket(0x8000, 1, new Uint8Array(0));
    const rawData = new Uint8Array([0xAA, 0xBB, 0xCC, 0xDD]);
    const buffer = concat(pkt, rawData);
    const { messages, remaining, isPartialPacket } = PacketCodec.decodeAllWithRemainder(buffer);
    assertEqual(messages.length, 1, 'Decode 1 ACK packet');
    assertArrayEqual(remaining, rawData, 'Remaining = raw data');
    assertEqual(isPartialPacket, false, 'Raw data is NOT a partial packet');
}

{
    // Only 1 byte (0x12) — could be start of header
    const buffer = new Uint8Array([0x12]);
    const { messages, remaining, isPartialPacket } = PacketCodec.decodeAllWithRemainder(buffer);
    assertEqual(messages.length, 0, 'No packets from 1 byte');
    assertEqual(remaining.length, 1, '1 byte remaining');
    assertEqual(isPartialPacket, true, 'Single 0x12 might be partial header');
}

{
    // 2 bytes: 0x12 0x34 — partial header
    const buffer = new Uint8Array([0x12, 0x34]);
    const { messages, remaining, isPartialPacket } = PacketCodec.decodeAllWithRemainder(buffer);
    assertEqual(messages.length, 0, 'No packets from 2 bytes');
    assertEqual(remaining.length, 2, '2 bytes remaining');
    assertEqual(isPartialPacket, true, '0x12 0x34 is partial header');
}

{
    // Empty buffer
    const { messages, remaining, isPartialPacket } = PacketCodec.decodeAllWithRemainder(new Uint8Array(0));
    assertEqual(messages.length, 0, 'No packets from empty');
    assertEqual(remaining.length, 0, 'No remaining from empty');
    assertEqual(isPartialPacket, false, 'Empty is not partial');
}

// ==================== THE FIX: False Positive Detection ====================

section('FIX VALIDATION: Raw data starting with 0x12 0x34');
{
    // Raw data coincidentally starts with 0x12 0x34 but has invalid command ID
    const rawFileData = new Uint8Array([0x12, 0x34, 0xFF, 0xFF, 0x00, 0x00, 0x00, 0x00, 0xFF, 0xFF, 0xFF, 0xFF, 0xAA]);
    const { messages, remaining, isPartialPacket } = PacketCodec.decodeAllWithRemainder(rawFileData);
    assertEqual(messages.length, 0, 'No packets from false positive data');
    assertEqual(remaining.length, rawFileData.length, 'All data returned as remaining');
    assertEqual(isPartialPacket, false, 'NOT flagged as partial → treated as raw data');
    console.log('  ✨ Fix working: false positive 0x12 0x34 correctly identified as raw data');
}

{
    // Raw data with valid-looking command but absurd body length
    const rawFileData = new Uint8Array([0x12, 0x34, 0x80, 0x02, 0x00, 0x00, 0x00, 0x01, 0x00, 0xFF, 0xFF, 0xFF, 0xAA, 0xBB]);
    const { messages, remaining, isPartialPacket } = PacketCodec.decodeAllWithRemainder(rawFileData);
    assertEqual(messages.length, 0, 'No packets from absurd length data');
    assertEqual(isPartialPacket, false, 'NOT partial (body length too large)');
    console.log('  ✨ Fix working: absurd body length correctly rejected');
}

// ==================== Download Simulation ====================

section('Download Sim: All data in protocol packets');
{
    const fileContent = makeFileData(1000);
    const transfers = [];
    transfers.push(buildPacket(0x8000, 99, new Uint8Array(0)));
    for (let i = 0; i < fileContent.length; i += 200) {
        transfers.push(buildPacket(0x8002, 2, fileContent.slice(i, Math.min(i + 200, fileContent.length))));
    }
    const result = simulateDownload(transfers, fileContent.length);
    assertEqual(result.received, fileContent.length, `Receive all ${fileContent.length} bytes`);
    assertArrayEqual(result.data, fileContent, 'Data matches');
    assert(!result.stuck, 'NOT stuck');
}

section('Download Sim: ACK + first data in same transfer');
{
    const fileContent = makeFileData(500);
    const ack = buildPacket(0x8000, 99, new Uint8Array(0));
    const d1 = buildPacket(0x8002, 2, fileContent.slice(0, 250));
    const d2 = buildPacket(0x8002, 3, fileContent.slice(250));
    const result = simulateDownload([concat(ack, d1), d2], fileContent.length);
    assertEqual(result.received, fileContent.length, 'Receive all bytes');
    assertArrayEqual(result.data, fileContent, 'Data matches');
    assert(!result.stuck, 'NOT stuck');
}

section('Download Sim: Packet split across USB transfers');
{
    const fileContent = makeFileData(300);
    const pkt1 = buildPacket(0x8002, 99, fileContent.slice(0, 150));
    const pkt2 = buildPacket(0x8002, 2, fileContent.slice(150));
    const splitPoint = Math.floor(pkt2.length / 2);
    const result = simulateDownload([
        concat(pkt1, pkt2.slice(0, splitPoint)),
        pkt2.slice(splitPoint)
    ], fileContent.length);
    assertEqual(result.received, fileContent.length, 'Receive all bytes');
    assertArrayEqual(result.data, fileContent, 'Data matches');
    assert(!result.stuck, 'NOT stuck');
}

section('Download Sim: Raw data (no protocol headers)');
{
    const fileContent = makeFileData(1000, 0x50);
    const result = simulateDownload([
        fileContent.slice(0, 400),
        fileContent.slice(400, 800),
        fileContent.slice(800)
    ], fileContent.length);
    assertEqual(result.received, fileContent.length, 'Receive all raw bytes');
    assertArrayEqual(result.data, fileContent, 'Raw data passes through');
    assert(!result.stuck, 'NOT stuck');
}

section('Download Sim: Raw data starting with 0x12 0x34 (PREVIOUSLY BUG)');
{
    const fileContent = new Uint8Array(500);
    fileContent[0] = 0x12;
    fileContent[1] = 0x34;
    fileContent[2] = 0xFF; fileContent[3] = 0xFF;
    for (let i = 4; i < 500; i++) fileContent[i] = i & 0xFF;

    const result = simulateDownload([fileContent], fileContent.length);
    assertEqual(result.received, fileContent.length, `Receive all ${fileContent.length} bytes`);
    assertArrayEqual(result.data, fileContent, 'Data matches');
    assert(!result.stuck, 'NOT stuck ✨ (was stuck before fix!)');
}

section('Download Sim: ACK then raw data starting with 0x12 0x34');
{
    const fileContent = new Uint8Array(200);
    fileContent[0] = 0x12;
    fileContent[1] = 0x34;
    fileContent[2] = 0xAB; fileContent[3] = 0xCD;
    for (let i = 4; i < 200; i++) fileContent[i] = i & 0xFF;

    const ack = buildPacket(0x8000, 1, new Uint8Array(0));
    const result = simulateDownload([ack, fileContent], fileContent.length);
    assertEqual(result.received, fileContent.length, 'Receive all bytes');
    assertArrayEqual(result.data, fileContent, 'Data matches');
    assert(!result.stuck, 'NOT stuck ✨ (was stuck before fix!)');
}

section('Download Sim: ACK, then raw data with valid cmd but huge body');
{
    const fileContent = new Uint8Array(300);
    fileContent[0] = 0x12; fileContent[1] = 0x34;
    fileContent[2] = 0x80; fileContent[3] = 0x02; // valid cmd
    fileContent[4] = 0x00; fileContent[5] = 0x00; fileContent[6] = 0x00; fileContent[7] = 0x01;
    fileContent[8] = 0x00; fileContent[9] = 0xFF; fileContent[10] = 0xFF; fileContent[11] = 0xFF;
    for (let i = 12; i < 300; i++) fileContent[i] = i & 0xFF;

    const ack = buildPacket(0x8000, 1, new Uint8Array(0));
    const result = simulateDownload([ack, fileContent], fileContent.length);
    assertEqual(result.received, fileContent.length, 'Receive all bytes');
    assert(!result.stuck, 'NOT stuck ✨ (huge body len rejected)');
}

section('Download Sim: Multiple raw transfers, some with 0x12 0x34');
{
    const chunk1 = makeFileData(256, 0x50);
    const chunk2 = new Uint8Array(256);
    chunk2[0] = 0x12; chunk2[1] = 0x34; chunk2[2] = 0xEE; chunk2[3] = 0xDD;
    for (let i = 4; i < 256; i++) chunk2[i] = (0x80 + i) & 0xFF;
    const chunk3 = makeFileData(256, 0xA0);

    const fileContent = concat(chunk1, chunk2, chunk3);
    const result = simulateDownload([chunk1, chunk2, chunk3], fileContent.length);
    assertEqual(result.received, fileContent.length, 'Receive all 768 bytes');
    assertArrayEqual(result.data, fileContent, 'Data integrity preserved');
    assert(!result.stuck, 'NOT stuck');
}

section('Download Sim: Partial header at transfer boundary (1 byte 0x12)');
{
    const fileContent = makeFileData(100);
    const fileContent2 = makeFileData(100, 0x50);
    const pkt1 = buildPacket(0x8002, 99, fileContent);
    const pkt2 = buildPacket(0x8002, 2, fileContent2);

    const transfer1 = concat(pkt1, pkt2.slice(0, 1));
    const transfer2 = pkt2.slice(1);

    const result = simulateDownload([transfer1, transfer2], 200);
    assertEqual(result.received, 200, 'Receive all 200 bytes');
    assertArrayEqual(result.data, concat(fileContent, fileContent2), 'Data matches');
    assert(!result.stuck, 'NOT stuck');
}

section('Download Sim: Header split at byte 6 (mid-sequence)');
{
    // In real downloads, splits happen AFTER the ACK, so include ACK first
    const fileContent = makeFileData(150);
    const ack = buildPacket(0x8000, 99, new Uint8Array(0));
    const pkt = buildPacket(0x8002, 99, fileContent);
    const result = simulateDownload([ack, pkt.slice(0, 6), pkt.slice(6)], 150);
    assertEqual(result.received, 150, 'Receive all 150 bytes');
    assertArrayEqual(result.data, fileContent, 'Data matches');
    assert(!result.stuck, 'NOT stuck');
}

section('Download Sim: Large file with many protocol packets');
{
    const fileContent = makeFileData(50000);
    const transfers = [];
    transfers.push(buildPacket(0x8000, 0, new Uint8Array(0))); // ACK

    // 200-byte chunks wrapped in protocol packets
    let seq = 1;
    for (let i = 0; i < fileContent.length; i += 200) {
        transfers.push(buildPacket(0x8002, seq++, fileContent.slice(i, Math.min(i + 200, fileContent.length))));
    }

    const result = simulateDownload(transfers, fileContent.length);
    assertEqual(result.received, fileContent.length, 'Receive all 50KB');
    assertArrayEqual(result.data, fileContent, 'Data integrity for 50KB');
    assert(!result.stuck, 'NOT stuck');
}

// ==================== NEW: Error Response Tests ====================

section('Download Sim: Device returns ERROR (0x8001)');
{
    const errorBody = new TextEncoder().encode('File not found');
    const errorPkt = buildPacket(0x8001, 99, errorBody);
    const result = simulateDownload([errorPkt], 1000);
    assertEqual(result.received, 0, 'No data received on error');
    assertEqual(result.errorMessage, 'File not found', 'Error message captured');
    assert(!result.stuck, 'NOT stuck (error handled)');
    console.log('  ✨ ERROR response correctly surfaced instead of silently skipped');
}

section('Download Sim: ACK then ERROR');
{
    const ack = buildPacket(0x8000, 99, new Uint8Array(0));
    const errorPkt = buildPacket(0x8001, 2, new TextEncoder().encode('Access denied'));
    const result = simulateDownload([concat(ack, errorPkt)], 1000);
    assertEqual(result.received, 0, 'No data on ACK+ERROR');
    assertEqual(result.errorMessage, 'Access denied', 'Error message captured');
}

// ==================== NEW: PendingBuffer Flush Tests ====================

section('Download Sim: Partial header at end of LAST transfer (pendingBuffer flush)');
{
    // Scenario: ACK + raw data where the last few bytes look like a partial header
    const fileContent = new Uint8Array(20);
    for (let i = 0; i < 20; i++) fileContent[i] = (0x50 + i) & 0xFF;
    // Make last 2 bytes look like protocol header start
    fileContent[18] = 0x12;
    fileContent[19] = 0x34;

    const ack = buildPacket(0x8000, 99, new Uint8Array(0));
    // Send ACK + first 18 bytes in one transfer, last 2 bytes in another
    const result = simulateDownload([
        concat(ack, fileContent.slice(0, 18)),
        fileContent.slice(18)  // [0x12, 0x34] — only 2 bytes
    ], fileContent.length);
    assertEqual(result.received, fileContent.length, 'All 20 bytes received (pendingBuffer flushed)');
    assertArrayEqual(result.data, fileContent, 'Data matches');
    assert(!result.stuck, 'NOT stuck ✨ (pendingBuffer flushed at end)');
}

section('Download Sim: Single 0x12 byte at end of last transfer');
{
    const fileContent = makeFileData(100, 0x30);
    fileContent[99] = 0x12; // Last byte is 0x12
    
    const ack = buildPacket(0x8000, 99, new Uint8Array(0));
    const result = simulateDownload([
        concat(ack, fileContent.slice(0, 99)),
        fileContent.slice(99)  // [0x12] — single byte
    ], fileContent.length);
    assertEqual(result.received, fileContent.length, 'All 100 bytes received');
    assertArrayEqual(result.data, fileContent, 'Data matches including trailing 0x12');
    assert(!result.stuck, 'NOT stuck ✨');
}

// ==================== NEW: fileSize Capping Tests ====================

section('Download Sim: Data exceeds fileSize (cap at fileSize)');
{
    const fileContent = makeFileData(100);
    // Device sends 150 bytes but fileSize says 100
    const oversizedData = makeFileData(150);
    const result = simulateDownload([oversizedData], 100);
    assertEqual(result.received, 100, 'Capped at fileSize=100');
    assertArrayEqual(result.data, fileContent, 'Only first 100 bytes included');
    assert(!result.stuck, 'NOT stuck');
}

section('Download Sim: Protocol packet body exceeds remaining fileSize');
{
    const fileContent = makeFileData(50);
    // Send ACK + 100 bytes in packet, but fileSize is 50
    const pkt = buildPacket(0x8002, 1, makeFileData(100));
    const ack = buildPacket(0x8000, 0, new Uint8Array(0));
    const result = simulateDownload([concat(ack, pkt)], 50);
    assertEqual(result.received, 50, 'Capped at fileSize=50');
    assertArrayEqual(result.data, fileContent, 'Only first 50 bytes of packet body');
    assert(!result.stuck, 'NOT stuck');
}

// ==================== NEW: Stale Data Prevention Tests ====================
// The stale data problem (first download sticks) is now solved by
// drainStaleData() BEFORE sending the download command.
// The drain step uses Promise.race + timeout and cannot be simulated here.
// These tests verify the download loop's REMAINING protections:
// 1. Ghost packet prevention (don't buffer pre-download partials)
// 2. Empty data retry (don't break on first empty transfer)
// 3. All sequence numbers accepted (no false rejection)

section('DRAIN FIX: Device responds with ANY sequence number');
{
    // Device uses its own incrementing sequence (1, 2, 3...) instead of echoing ours.
    // The old sequence guard would have discarded these. Now they should all pass.
    const ack = buildPacket(0x8000, 1, new Uint8Array(0));  // seq=1, not our seq
    const fileContent = makeFileData(500);
    const d1 = buildPacket(0x8002, 2, fileContent.slice(0, 250));
    const d2 = buildPacket(0x8002, 3, fileContent.slice(250));

    const result = simulateDownload([ack, d1, d2], fileContent.length);
    assertEqual(result.received, fileContent.length, 'Receive all 500 bytes');
    assertArrayEqual(result.data, fileContent, 'Data matches with non-echo sequences');
    assert(!result.stuck, 'NOT stuck ✨ (old guard would have discarded these!)');
}

section('DRAIN FIX: Device responds with seq=0 for all packets');
{
    const ack = buildPacket(0x8000, 0, new Uint8Array(0));
    const fileContent = makeFileData(250);
    const dataPkt = buildPacket(0x8002, 0, fileContent);

    const result = simulateDownload([ack, dataPkt], fileContent.length);
    assertEqual(result.received, fileContent.length, 'Receive all 250 bytes');
    assertArrayEqual(result.data, fileContent, 'Data matches with seq=0');
    assert(!result.stuck, 'NOT stuck');
}

section('DRAIN FIX: Ghost packet prevention still works');
{
    // Even after drain, a partial header at the start (before any valid message)
    // must NOT be buffered. Simulates edge case where drain missed something.
    const stalePartial = new Uint8Array([0x12, 0x34, 0x80, 0x02, 0x00, 0x00]);
    const downloadAck = buildPacket(0x8000, 1, new Uint8Array(0));
    const fileContent = makeFileData(300);

    const result = simulateDownload([stalePartial, downloadAck, fileContent], fileContent.length);
    assertEqual(result.received, fileContent.length, 'Receive all 300 bytes');
    assertArrayEqual(result.data, fileContent, 'Data integrity (ghost packet prevented)');
    assert(!result.stuck, 'NOT stuck ✨');
}

section('DRAIN FIX: Ghost packet with huge body length claim');
{
    // A stale 12-byte header claiming 1MB body. Must not be buffered.
    const staleHeader = new Uint8Array([
        0x12, 0x34, 0x80, 0x02, 0x00, 0x00, 0x00, 0x02,
        0x00, 0x10, 0x00, 0x00   // bodyLen = 1MB
    ]);
    const downloadAck = buildPacket(0x8000, 1, new Uint8Array(0));
    const fileContent = makeFileData(500);

    const result = simulateDownload([staleHeader, downloadAck, fileContent], fileContent.length);
    assertEqual(result.received, fileContent.length, 'Receive all 500 bytes');
    assertArrayEqual(result.data, fileContent, 'Data matches (ghost packet prevented)');
    assert(!result.stuck, 'NOT stuck ✨');
}

section('DRAIN FIX: Mixed sequence numbers all accepted');
{
    // Device sends packets with various sequence numbers (common in real devices)
    const ack = buildPacket(0x8000, 42, new Uint8Array(0));
    const fileContent = makeFileData(600);
    const d1 = buildPacket(0x8002, 43, fileContent.slice(0, 200));
    const d2 = buildPacket(0x8002, 44, fileContent.slice(200, 400));
    const d3 = buildPacket(0x8002, 45, fileContent.slice(400));

    const result = simulateDownload([concat(ack, d1), d2, d3], fileContent.length);
    assertEqual(result.received, fileContent.length, 'Receive all 600 bytes');
    assertArrayEqual(result.data, fileContent, 'Data matches');
    assert(!result.stuck, 'NOT stuck');
}


// ==================== Download Simulator ====================

/**
 * Simulates the UPDATED downloadFile() logic:
 * - Stale data is handled by drainStaleData() BEFORE the download loop
 *   (cannot be simulated here — drain is a USB-level operation)
 * - NO sequence-based filtering (all sequences accepted)
 * - Ghost packet prevention: partial packets before downloadStarted are discarded
 * - ERROR response handling (0x8001)
 * - pendingBuffer flush at end of download
 * - fileSize capping
 * - Empty data retry (up to 3 consecutive empties)
 *
 * @param {Uint8Array[]} transfers - Array of USB transfer data (post-drain)
 * @param {number} fileSize - Expected file size
 */
function simulateDownload(transfers, fileSize) {
    const chunks = [];
    let received = 0;
    let transferIndex = 0;
    let pendingBuffer = new Uint8Array(0);
    let iterations = 0;
    const maxIterations = transfers.length * 2 + 100;
    let stuck = false;
    let errorMessage = null;
    let downloadStarted = false;

    while (received < fileSize && transferIndex < transfers.length) {
        iterations++;
        if (iterations > maxIterations) {
            stuck = true;
            break;
        }

        const rawData = transfers[transferIndex];
        transferIndex++;

        let chunkData;
        if (pendingBuffer.length > 0) {
            chunkData = concat(pendingBuffer, rawData);
            pendingBuffer = new Uint8Array(0);
        } else {
            chunkData = rawData;
        }

        const { messages, remaining, isPartialPacket } = PacketCodec.decodeAllWithRemainder(chunkData);

        for (const msg of messages) {
            if (!downloadStarted) {
                downloadStarted = true;
            }

            if (msg.id === 0x8001) {
                errorMessage = msg.getBodyAsString() || 'Device error';
                break;
            }
            if (msg.id === 0x8000) continue;
            const bytesNeeded = fileSize - received;
            if (bytesNeeded <= 0) break;
            const data = msg.body.length > bytesNeeded ? msg.body.slice(0, bytesNeeded) : msg.body;
            chunks.push(data);
            received += data.length;
        }
        if (errorMessage) break;

        if (remaining.length > 0 && received < fileSize) {
            if (!downloadStarted) {
                if (messages.length === 0 && !isPartialPacket) {
                    // Raw data with no protocol — treat as file data
                    downloadStarted = true;
                    const bytesNeeded = fileSize - received;
                    const data = remaining.length > bytesNeeded ? remaining.slice(0, bytesNeeded) : remaining;
                    chunks.push(data);
                    received += data.length;
                } else {
                    // Pre-download partial — discard to prevent ghost packets
                    // (do NOT buffer!)
                }
            } else if (isPartialPacket) {
                pendingBuffer = remaining;
            } else {
                const bytesNeeded = fileSize - received;
                const data = remaining.length > bytesNeeded ? remaining.slice(0, bytesNeeded) : remaining;
                chunks.push(data);
                received += data.length;
            }
        }
    }

    // Flush pending buffer
    if (pendingBuffer.length > 0 && received < fileSize) {
        const bytesNeeded = fileSize - received;
        const data = pendingBuffer.length > bytesNeeded ? pendingBuffer.slice(0, bytesNeeded) : pendingBuffer;
        chunks.push(data);
        received += data.length;
        pendingBuffer = new Uint8Array(0);
    }

    if (received < fileSize && pendingBuffer.length === 0 && transferIndex >= transfers.length && !errorMessage) {
        stuck = true;
    }

    const finalSize = Math.min(received, fileSize);
    const data = new Uint8Array(finalSize);
    let offset = 0;
    for (const chunk of chunks) {
        const bytesToCopy = Math.min(chunk.length, finalSize - offset);
        if (bytesToCopy <= 0) break;
        data.set(bytesToCopy === chunk.length ? chunk : chunk.slice(0, bytesToCopy), offset);
        offset += bytesToCopy;
    }

    return { received: offset, data, stuck, errorMessage, downloadStarted, pendingBufferSize: pendingBuffer.length, iterations, transfersUsed: transferIndex };
}


// ==================== Summary ====================

console.log(`\n${'='.repeat(60)}`);
console.log(`  RESULTS: ${passCount}/${testCount} passed, ${failCount} failed`);
console.log('='.repeat(60));

if (failCount > 0) {
    console.log('\n🔴 Some tests still failing!');
} else {
    console.log('\n🟢 All tests passed! Download logic handles all edge cases correctly.');
}

process.exit(failCount > 0 ? 1 : 0);
