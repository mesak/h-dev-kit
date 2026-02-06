/**
 * 檔案名稱與下載功能測試
 * 
 * 測試檔案名稱解析、下載路徑處理是否正常
 * Run: node tests/test-filename.js
 */

import { FileListParser } from '../src/parsers/FileListParser.js';

let testCount = 0;
let passCount = 0;
let failCount = 0;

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

function section(name) {
    console.log(`\n${'='.repeat(60)}`);
    console.log(`  ${name}`);
    console.log('='.repeat(60));
}

// ==================== 測試檔案名稱解析 ====================

section('檔案名稱解析測試');

{
    // 測試典型的 HiDock 檔案名稱格式
    const testData = new Uint8Array([
        0x05, 0x00, 0x00, 0x1C, // Entry marker + nameLen=28
        // "2026Jan16-100015-Rec18.hda" (28 bytes)
        0x32, 0x30, 0x32, 0x36, 0x4A, 0x61, 0x6E, 0x31,
        0x36, 0x2D, 0x31, 0x30, 0x30, 0x30, 0x31, 0x35,
        0x2D, 0x52, 0x65, 0x63, 0x31, 0x38, 0x2E, 0x68,
        0x64, 0x61, 0x00, 0x00,
        0x00, // Skip byte
        0x00, 0x00, 0x10, 0x00, // Size = 4096 bytes
        ...new Array(27).fill(0x00) // Metadata
    ]);

    const files = FileListParser.parse(testData);
    assertEqual(files.length, 1, '應該解析出 1 個檔案');
    
    if (files.length > 0) {
        assertEqual(files[0].name, '2026Jan16-100015-Rec18.hda', '檔案名稱應該正確解析（null 字元已清理）');
        assertEqual(files[0].rawName, '2026Jan16-100015-Rec18.hda\0\0', 'rawName 應保留原始 null 字元');
        console.log(`     顯示名: "${files[0].name}" (len=${files[0].name.length})`);
        console.log(`     原始名: rawName len=${files[0].rawName.length}`);
        console.log(`     Hex: ${Array.from(new TextEncoder().encode(files[0].name)).map(b => b.toString(16).padStart(2, '0')).join(' ')}`);
        
        // 檢查是否有尾隨的 null 字元
        const hasNullTerminator = files[0].name.includes('\0');
        if (hasNullTerminator) {
            console.log(`  ⚠️ 檔案名稱包含 null 字元（0x00），這可能導致檔案名稱顯示或下載異常`);
        }
    }
}

section('檔案名稱 Null 終止符測試');

{
    // 模擬實際設備可能回傳的資料：檔案名稱後面帶 null 字元
    const nameWithNull = '2026Jan16-100015-Rec18.hda\0\0';
    const nameBytes = new TextEncoder().encode(nameWithNull);
    
    const testData = new Uint8Array([
        0x05, 0x00, 0x00, nameBytes.length,
        ...nameBytes,
        0x00, // Skip
        0x00, 0x00, 0x10, 0x00, // Size
        ...new Array(27).fill(0x00)
    ]);

    const files = FileListParser.parse(testData);
    if (files.length > 0) {
        const filename = files[0].name;
        const hasNull = filename.includes('\0');
        
        console.log(`  原始檔名: "${filename}"`);
        console.log(`  檔名長度: ${filename.length}`);
        console.log(`  包含 null: ${hasNull}`);
        
        if (hasNull) {
            const cleaned = filename.replace(/\0/g, '');
            console.log(`  清理後: "${cleaned}"`);
            console.log(`  清理後長度: ${cleaned.length}`);
            
            console.log(`\n  💡 建議：在 FileListParser.parse() 中清理檔案名稱的 null 字元`);
        }
    }
}

section('中文檔案名稱測試');

{
    // 測試含中文的檔案名
    const chineseName = '錄音_2026_01_16.hda';
    const nameBytes = new TextEncoder().encode(chineseName);
    
    const testData = new Uint8Array([
        0x05, 0x00, 0x00, nameBytes.length,
        ...nameBytes,
        0x00,
        0x00, 0x00, 0x20, 0x00,
        ...new Array(27).fill(0x00)
    ]);

    const files = FileListParser.parse(testData);
    if (files.length > 0) {
        assertEqual(files[0].name, chineseName, '中文檔案名稱應該正確解析');
        console.log(`  中文檔名: "${files[0].name}"`);
    }
}

section('特殊字元檔案名稱測試');

{
    // 測試包含特殊字元的檔名
    const specialNames = [
        'file with spaces.hda',
        'file-with-dash.hda',
        'file_with_underscore.hda',
        'file.multiple.dots.hda'
    ];

    for (const name of specialNames) {
        const nameBytes = new TextEncoder().encode(name);
        const testData = new Uint8Array([
            0x05, 0x00, 0x00, nameBytes.length,
            ...nameBytes,
            0x00,
            0x00, 0x00, 0x10, 0x00,
            ...new Array(27).fill(0x00)
        ]);

        const files = FileListParser.parse(testData);
        if (files.length > 0) {
            assertEqual(files[0].name, name, `特殊字元檔名 "${name}" 應該正確解析`);
        }
    }
}

section('檔案名稱長度邊界測試');

{
    // 測試空檔名
    const testData1 = new Uint8Array([
        0x05, 0x00, 0x00, 0x00, // nameLen = 0
        0x00,
        0x00, 0x00, 0x10, 0x00,
        ...new Array(27).fill(0x00)
    ]);
    
    const files1 = FileListParser.parse(testData1);
    if (files1.length > 0) {
        assertEqual(files1[0].name, '', '空檔名應該解析為空字串');
    }
}

{
    // 測試超長檔名（255 字元）
    const longName = 'a'.repeat(255) + '.hda';
    const nameBytes = new TextEncoder().encode(longName);
    
    if (nameBytes.length <= 255) {
        const testData = new Uint8Array([
            0x05, 0x00, 0x00, nameBytes.length,
            ...nameBytes,
            0x00,
            0x00, 0x00, 0x10, 0x00,
            ...new Array(27).fill(0x00)
        ]);

        const files = FileListParser.parse(testData);
        if (files.length > 0) {
            assertEqual(files[0].name.length, longName.length, '超長檔名長度應該正確');
        }
    }
}

section('實際設備資料模擬');

{
    // 模擬真實設備回傳的多個檔案
    function buildFileEntry(name, size) {
        const nameBytes = new TextEncoder().encode(name);
        const entry = new Uint8Array(4 + nameBytes.length + 1 + 4 + 27);
        entry[0] = 0x05;
        entry[3] = nameBytes.length;
        entry.set(nameBytes, 4);
        const sizeOffset = 4 + nameBytes.length + 1;
        entry[sizeOffset] = (size >> 24) & 0xFF;
        entry[sizeOffset + 1] = (size >> 16) & 0xFF;
        entry[sizeOffset + 2] = (size >> 8) & 0xFF;
        entry[sizeOffset + 3] = size & 0xFF;
        return entry;
    }

    const entries = [
        buildFileEntry('2026Jan16-100015-Rec01.hda', 1024000),
        buildFileEntry('2026Jan16-110030-Rec02.hda', 2048000),
        buildFileEntry('2026Jan16-120045-Rec03.hda', 512000)
    ];

    const combined = new Uint8Array(
        entries.reduce((sum, e) => sum + e.length, 0)
    );
    let offset = 0;
    for (const entry of entries) {
        combined.set(entry, offset);
        offset += entry.length;
    }

    const files = FileListParser.parse(combined);
    assertEqual(files.length, 3, '應該解析出 3 個檔案');
    
    for (let i = 0; i < files.length; i++) {
        console.log(`  檔案 ${i + 1}: ${files[i].name} (${FileListParser.formatSize(files[i].size)})`);
    }
}

// ==================== 總結 ====================

console.log(`\n${'='.repeat(60)}`);
console.log(`  測試結果: ${passCount}/${testCount} 通過, ${failCount} 失敗`);
console.log('='.repeat(60));

if (failCount > 0) {
    console.log('\n🔴 發現問題需要修復');
} else {
    console.log('\n🟢 所有測試通過');
}

process.exit(failCount > 0 ? 1 : 0);
