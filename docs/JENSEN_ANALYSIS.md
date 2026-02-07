# Jensen 連接下載流程分析

基於 jensen 目錄的原始碼分析，以下是 Jensen 設備的連接與下載流程推測。

---

## 1. 架構設計 - 分層模型

Jensen 採用 **清晰的分層架構**，非常不同於我們當前的實現：

```
┌─────────────────────────────┐
│   High-Level API (Jensen)   │  ← 用戶直接調用
│   - connect/disconnect       │
│   - listFiles/downloadFile   │
│   - getDeviceInfo等         │
└──────────────┬──────────────┘
               │
┌──────────────▼──────────────┐
│   Handler Registry           │  ← 命令響應分發層
│   - deviceHandlers           │
│   - fileHandlers             │
│   - bluetoothHandlers        │
│   - realtimeHandlers         │
└──────────────┬──────────────┘
               │
┌──────────────▼──────────────┐
│   Protocol Layer             │  ← 通訊協議層
│   - ProtocolMessage          │
│   - MessageBuffer            │
│   - encoder/decoder          │
└──────────────┬──────────────┘
               │
┌──────────────▼──────────────┐
│   Transport Layer            │  ← USB/Bluetooth 實現
│   - send/receive             │
│   - open/close               │
└─────────────────────────────┘
```

---

## 2. 連接流程

### 初始化
```javascript
const device = new Jensen({
    name: 'Device Name',
    transport: transportLayer,  // 外部注入（USB 或 Bluetooth）
    requestTimeout: 5000,
    autoRetry: true,
    maxRetries: 3,
    logLevel: 'INFO'
});
```

### 特點
- **Transport 可配置**：支持任何實現 `send()/receive()` 的傳輸層
- **自動重試**：內置 3 次重試機制
- **請求超時**：5000ms 全局超時
- **日誌系統**：結構化日誌輸出

### 連接執行
```javascript
await device.connect()
  ↓
transport.open()
  ↓
isConnected = true
  ↓
準備發送命令
```

---

## 3. 命令系統 - 序列號對應

Jensen 的核心創新：**序列號 (Sequence) 對應**

```javascript
// 命令格式
{
    header: 0x1234,
    command: 0x15,           // DOWNLOAD_FILE
    sequence: 42,            // 唯一請求編號
    bodyLength: 128,
    body: <filename bytes>
}
```

### 發送命令流程
```javascript
sendCommand(command, options)
  ├─ command 轉換為 ProtocolMessage
  ├─ 分配 sequence 編號 (遞增)
  ├─ 序列化為二進制：0x1234 + cmd + seq + len + body
  ├─ transport.send(serialized)
  └─ 創建 pending request
      └─ pendingRequests.set(sequence, { resolve, reject })
      └─ 啟動超時計時器 (5000ms)
      └─ 返回 Promise，等待響應
```

### 響應匹配機制
```javascript
收到響應消息
  ├─ 解析 sequence 編號
  ├─ 查表：pendingRequests.get(sequence)
  ├─ 查詢對應的 handler
  ├─ handler 解析響應內容
  └─ resolve Promise，返回結果
```

**優點**：
- ✅ 支持**並發命令**（不同 sequence 號各自獨立）
- ✅ 自動超時檢測
- ✅ 清晰的請求-響應配對

---

## 4. 檔案下載流程 - 狀態驅動

### 命令定義
```javascript
COMMANDS = {
    TRANSFER_FILE: 0x10,      // 啟動下載
    DOWNLOAD_FILE: 0x15,      // 查詢下載進度
    LIST_FILES: 0x11          // 列表檔案
}
```

### 下載流程

```
step1: 列表檔案
  device.listFiles()
    └─ 發送 LIST_FILES 命令
    └─ handleListFiles() 解析
    └─ 返回 { files: [...] }

step2: 啟動下載
  device.downloadFile(filename)
    ├─ 發送 TRANSFER_FILE 命令 (檔名作為 body)
    └─ 等待 sequence 號對應的響應

step3: 接收下載進度
  handleDownloadFile(message)
    ├─ 解析響應 body：
    │   [Status(1B)]
    │   [TransferId(4B)]
    │   [BytesSent(4B)]
    │   [Speed(2B)]
    │   [FileSize(4B)]
    └─ 返回 {
         transferId,
         bytesSent,
         fileSize,
         progress: (bytesSent / fileSize * 100),
         inProgress: true/false
       }

step4: 監控進度
  loop {
    await delay(500)
    device.getDownloadStatus(transferId)
      └─ 輪詢查詢進度
      └─ 直到完成
  }

step5: 完成
  如果 response.status === SUCCESS
    └─ 下載完成
  否則
    └─ 重試 (maxRetries 次)
```

### 核心特點

| 特性 | Jensen | 我們的實現 |
|------|--------|---------|
| **流程模型** | 命令請求 + 狀態輪詢 | 串流式連續讀取 |
| **進度反饋** | 設備主動回報（TransferId + 進度） | 計算接收字節數 |
| **重試策略** | 按 transferId 重試 | 無序列化，每次從頭 |
| **序列控制** | sequence 號對應 | 無（靠時序） |
| **並發** | ✅ 支持多個同時命令 | ❌ 不支持 |

---

## 5. 協議層 - 消息格式

### ProtocolMessage 序列化

```
[Header]    [Command] [Sequence] [Length] [Body...]
 0x12 0x34   2 bytes   4 bytes    4 bytes  N bytes

範例：下載 "audio.hda"
  0x 12 34 00 10 00 00 00 2A 00 00 00 09 61 75 64 69 6F 2E 68 64 61
     └─┬─┘ └───┬───┘ └─────┬─────┘ └─────┬─────┘ └──────┬──────┘
      Header  TRANSFER_FILE  seq=42   len=9   "audio.hda"
```

### MessageBuffer - 增量解析

```javascript
class MessageBuffer {
    buffer: Uint8Array (100KB)
    length: number
    
    append(data)
      └─ 串接新收到的 USB 數據
      └─ 自動擴展緩衝區
    
    extractMessage()
      ├─ 搜尋 0x1234 標頭
      ├─ 讀取長度欄位
      ├─ 檢查是否完整
      ├─ 如果完整，提取並移除
      └─ 返回下一個消息或 null
}
```

**優點**：
- ✅ 增量處理分片消息
- ✅ 自動查找幀邊界
- ✅ 支持同時多個消息

---

## 6. 響應處理 - Handler 註冊

### FileHandlers 的下載響應解析

```javascript
handleDownloadFile(message) {
    // 響應格式
    // [Status(1B)][TransferId(4B)][BytesSent(4B)][Speed(2B)][FileSize(4B)]
    
    const status = body[0]              // 0x00=成功, 0x01=進行中
    const transferId = read32BE(body, 1) // 轉移 ID
    const bytesSent = read32BE(body, 5)   // 已傳輸字節
    const speed = read16BE(body, 9)       // 速度 (KB/s)
    const fileSize = read32BE(body, 11)   // 檔案總大小
    
    return {
        transferId,
        bytesSent,
        fileSize,
        speed,
        progress: (bytesSent / fileSize * 100),
        complete: (status === SUCCESS),
        inProgress: (status === IN_PROGRESS)
    }
}
```

### 所有響應類型

| 命令 | 響應 Handler | 返回內容 |
|------|-------------|---------|
| TRANSFER_FILE | handleTransferFile | { transferId, ... } |
| LIST_FILES | handleListFiles | { files: [...], count } |
| DOWNLOAD_FILE | handleDownloadFile | { progress, bytesSent, fileSize } |
| GET_FILE_INFO | handleGetFileInfo | { name, size, type, crc32 } |
| DELETE_FILE | handleDeleteFile | { success } |

---

## 7. 與我們實現的主要差異

### Jensen 優勢
```
✅ 支持並發命令（sequence 號隔離）
✅ 設備主動回報進度（polling 模式）
✅ 有 transferId 作為傳輸會話標識符
✅ 清晰的分層架構（Transport 可插拔）
✅ 內置重試與超時機制
✅ Handler 註冊式設計（易於擴展）
```

### 我們的優勢
```
✅ 串流式連續讀取（無需輪詢）
✅ USB IN 端口直接數據（低延遲）
✅ PacketCodec 智能驗證（避免誤判）
✅ 下載前 drain stale data（消除混流）
✅ 支持 File System Access API
```

---

## 8. 完整下載生命週期 (Jensen)

```
┌─────────────────────────────────────┐
│ device.downloadFile('audio.hda')    │
└──────────────┬──────────────────────┘
               ↓
    ┌─────────────────────────┐
    │ sendCommand(            │
    │   TRANSFER_FILE,        │
    │   filename='audio.hda'  │
    │ )                       │
    └──────────────┬──────────┘
                   ↓
    ┌─────────────────────────┐
    │ serialize() →           │
    │ 0x1234 0x0010 seq len   │
    │ 'audio.hda' (9 bytes)   │
    └──────────────┬──────────┘
                   ↓
    ┌─────────────────────────┐
    │ transport.send(binary)  │
    └──────────────┬──────────┘
                   ↓
    ┌─────────────────────────┐
    │ pendingRequests.set(seq)│
    │ startTimeout(5000ms)    │
    │ await Promise           │
    └──────────────┬──────────┘
                   ↓
    ┌─────────────────────────┐
    │ 設備準備下載            │
    │ 返回: transferId=0x2342 │
    └──────────────┬──────────┘
                   ↓
    ┌─────────────────────────┐
    │ handleTransferFile()    │
    │ extractTransferId()     │
    └──────────────┬──────────┘
                   ↓
    ┌─────────────────────────┐
    │ resolve(transferId)     │
    └──────────────┬──────────┘
                   ↓
    ┌─────────────────────────┐
    │ 等待數據到達            │
    │ messageBuffer 接收       │
    │ 0x1234 0x8015 seq ...   │
    │ (0x8015 = 下載中)       │
    └──────────────┬──────────┘
                   ↓
    ┌─────────────────────────┐
    │ extractMessage()        │
    │ 查找下個完整消息        │
    └──────────────┬──────────┘
                   ↓
    ┌─────────────────────────┐
    │ 解析 sequence 號        │
    │ 查 pendingRequests[seq] │
    └──────────────┬──────────┘
                   ↓
    ┌─────────────────────────┐
    │ 路由到對應 handler      │
    │ handleDownloadFile()    │
    └──────────────┬──────────┘
                   ↓
    ┌─────────────────────────┐
    │ 解析進度報告            │
    │ bytesSent=1024000       │
    │ fileSize=10485760       │
    │ progress=9.77%          │
    └──────────────┬──────────┘
                   ↓
    ┌─────────────────────────┐
    │ onProgress(1024000,     │
    │            10485760)    │
    └──────────────┬──────────┘
                   ↓
    ┌─────────────────────────┐
    │ 迴圈輪詢進度            │
    │ 每 500ms 查詢一次       │
    │ 直到 progress == 100%   │
    └──────────────┬──────────┘
                   ↓
    ┌─────────────────────────┐
    │ 下載完成                │
    │ status === SUCCESS      │
    └─────────────────────────┘
```

---

## 9. 猜測結論

### Jensen 的設計哲學
1. **請求-響應模式**
   - 每個命令有唯一 sequence 號
   - 響應自動配對到相應請求
   - 天然支持並發

2. **狀態輪詢**
   - 設備主動報告進度（非被動讀取）
   - 下載通過 transferId 持續進行
   - 用戶可動態查詢狀態

3. **模塊化架構**
   - Transport 可插拔（USB/Bluetooth/網絡都可）
   - Handler 易於添加
   - 協議層獨立於傳輸層

4. **安全性考量**
   - 完整的超時機制
   - 自動重試
   - 結構化的錯誤處理

### 我們的設計哲學（對比）
1. **流式處理**
   - 連續讀取 USB IN 端口
   - 實時計算接收進度
   - 低延遲，適合大檔案

2. **智能驗證**
   - PacketCodec 驗證包頭
   - isPartialPacket 防止幻包
   - 自動 drain stale data

3. **簡化與效率**
   - 無需 transferId 追蹤
   - 無需輪詢機制
   - 直接面向原始二進制數據

---

## 10. 建議整合方向

### 可以學習的地方
- ✅ **Handler 註冊系統**：添加類似的可擴展命令分發
- ✅ **Sequence 號機制**：支持並發命令（雖然下載不需要）
- ✅ **Transport 抽象**：讓 HiDockDevice 支持多種傳輸層
- ✅ **結構化日誌**：改進 Logger，支持多個日誌層級

### 保留我們的優勢
- ✅ **PacketCodec 驗證**：继续使用智能包頭檢驗
- ✅ **流式下載**：實時進度，無輪詢開銷
- ✅ **drainStaleData**：防止 USB 緩衝混流

### 可能的混合方案
```javascript
// 結合兩者的最佳實踐
class HiDockDevice {
    // Jensen 的 handler 註冊
    handlers = new HandlerRegistry()
    
    // 我們的智能包頭驗證
    codec = new PacketCodec()
    
    // Jensen 的 sequence 號機制
    pendingRequests = new Map()
    
    // 我們的 drain + 流式下載
    async drainStaleData() { ... }
    async downloadFile(filename) {
        // 先 drain
        // 然後流式讀取（無需輪詢）
        // 實時回調 onProgress
    }
}
```
