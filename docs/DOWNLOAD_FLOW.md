# Browser Demo 下載流程文件

## 概述

本文件詳細說明 `browser-demo.html` 中的檔案下載流程，包括 UI 交互、USB 通信、數據驗證與進度反饋的完整工作流。

---

## 1. 初始化連接

### 用戶操作
用戶點擊「連接設備」按鈕

### 流程
```
connectBtn 事件監聽器觸發
  ↓
manager.requestDevice()
  └─ 打開瀏覽器 WebUSB 設備選擇器
  └─ 用戶選擇 HiDock 設備
  ↓
device.getDeviceInfo()
  └─ 獲取設備信息：productName, VID, PID
  ↓
更新 UI 狀態：
  ├─ 連接狀態改為「已連接」（綠色）
  ├─ 啟用「刷新列表」按鈕
  ├─ 禁用「連接設備」按鈕
  ├─ 啟用「斷開連接」按鈕
  └─ 顯示設備信息
  ↓
日誌記錄：「已連接: [設備名稱]」✅
  ↓
自動調用 refreshFiles() 獲取檔案列表
```

### 相關代碼
```javascript
connectBtn.addEventListener('click', async () => {
    log('請求設備連接...');
    device = await manager.requestDevice();
    
    const info = await device.getDeviceInfo();
    deviceInfo.textContent = `${info.productName} (VID: ${info.vendorId} | PID: ${info.productId})`;
    
    updateConnectionUI(true);
    log(`已連接: ${info.productName}`, 'success');
    
    await refreshFiles();
});
```

---

## 2. 獲取檔案列表

### 觸發方式
- 用戶點擊「刷新列表」按鈕，或
- 連接設備後自動調用

### 流程
```
refreshFiles() 函數執行
  ↓
device.getFileList()
  └─ 發送 GET_FILE_LIST 命令至設備
  └─ 設備回傳原始檔案數據
  ↓
FileListParser.parse(rawData)
  └─ 解析每個檔案項：
    ├─ 檔案名稱（已清理 null 字符 \0）
    ├─ 檔案大小（字節數）
    └─ 檔案日期（若設備支持）
  ↓
renderFiles() 渲染 UI
  └─ 對每個檔案生成列表項：
    ├─ 檔案名稱
    ├─ 格式化大小 (KB/MB) via FileListParser.formatSize()
    ├─ 日期時間戳 (toLocaleString)
    └─ 「下載」按鈕 (onclick="downloadFile(index)")
  ↓
日誌記錄：「找到 N 個檔案」✅
```

### 相關代碼
```javascript
async function refreshFiles() {
    if (!device) return;

    try {
        log('正在獲取檔案列表...');
        files = await device.getFileList();
        renderFiles();
        log(`找到 ${files.length} 個檔案`, 'success');
    } catch (error) {
        log(`獲取檔案列表失敗: ${error.message}`, 'error');
    }
}

function renderFiles() {
    if (files.length === 0) {
        fileList.innerHTML = '<div class="empty-state">沒有找到檔案</div>';
        return;
    }

    fileList.innerHTML = files.map((file, index) => `
        <div class="file-item">
            <div class="file-info">
                <span class="file-name">${file.name}</span>
                <span class="file-meta">
                    ${FileListParser.formatSize(file.size)}
                    ${file.date ? ` • ${file.date.toLocaleString()}` : ''}
                </span>
            </div>
            <button class="btn btn-secondary" onclick="downloadFile(${index})">下載</button>
        </div>
    `).join('');
}
```

---

## 3. 觸發下載

### 用戶操作
用戶點擊某個檔案列表項的「下載」按鈕

### 流程
```
downloadFile(index) 函數執行
  ↓
檢查條件：
  ├─ 檔案對象存在 (files[index])
  └─ 設備已連接 (device)
  ↓
創建下載控制器
  └─ new AbortController()
  └─ 允許用戶中途取消下載
  ↓
顯示下載進度卡片
  ├─ downloadCard.style.display = 'block'
  ├─ 初始化進度：width = 0%
  ├─ 狀態文本：「下載中: [檔案名稱]」
  └─ 啟用「停止下載」按鈕
  ↓
調用 device.downloadToFile()
  ├─ 參數1: filename (使用 rawName 兼容 null 終止符)
  ├─ 參數2: fileSize (檔案大小)
  ├─ 參數3: fileHandle = null (瀏覽器彈出保存對話框)
  └─ 參數4: options
      ├─ onProgress: 進度回調函數
      └─ signal: AbortController 信號
  ↓
日誌記錄：「開始下載: [檔案名稱]」
```

### 相關代碼
```javascript
window.downloadFile = async function (index) {
    const file = files[index];
    if (!file || !device) return;

    // 重置 UI
    downloadCard.style.display = 'block';
    downloadStatus.textContent = `下載中: ${file.name}`;
    progressFill.style.width = '0%';
    cancelDownloadBtn.disabled = false;

    // 創建新 AbortController
    currentAbortController = new AbortController();

    try {
        log(`開始下載: ${file.name}`);

        await device.downloadToFile(file.rawName || file.name, file.size, null, {
            onProgress: (received, total) => {
                const percent = (received / total * 100).toFixed(1);
                progressFill.style.width = `${percent}%`;
                downloadStatus.textContent = `下載中: ${file.name} (${percent}%)`;
            },
            signal: currentAbortController.signal
        });

        log(`下載完成: ${file.name}`, 'success');
        downloadStatus.textContent = `下載完成: ${file.name}`;
    } catch (error) {
        // 錯誤處理...
    } finally {
        currentAbortController = null;
        cancelDownloadBtn.disabled = true;
    }
};
```

---

## 4. 實時進度更新

### 機制
每當 HiDockDevice 接收到新的 USB 數據塊時，觸發 `onProgress` 回調

### 流程
```
USB 數據到達（PacketCodec 解碼數據塊）
  ↓
下載循環計算已接收字節數 (received)
  ↓
onProgress(received, total) 回調觸發
  ├─ 計算進度百分比
  │   └─ percent = (received / total * 100).toFixed(1)
  ├─ 更新進度條
  │   └─ progressFill.style.width = `${percent}%`
  └─ 更新狀態文本
      └─ `下載中: [檔案名稱] (xx.x%)`
  ↓
用戶看到實時進度視圖更新
```

### 進度條 CSS
```css
.progress-bar {
    width: 100%;
    height: 8px;
    background: var(--border);
    border-radius: 4px;
    overflow: hidden;
}

.progress-fill {
    height: 100%;
    background: linear-gradient(90deg, var(--primary), #a855f7);
    transition: width 0.2s;  /* 平滑過渡 */
}
```

---

## 5. 下載完成、取消或出錯

### 場景 A: 下載成功完成
```
received == fileSize
  ↓
downloadToFile() 返回成功
  ↓
日誌記錄：「下載完成: [檔案名稱]」✅
  ↓
狀態文本更新：「下載完成: [檔案名稱]」
  ↓
文件已保存到本地
```

### 場景 B: 用戶點擊「停止下載」
```
用戶點擊「停止下載」按鈕
  ↓
currentAbortController.abort()
  └─ 發送取消信號到下載流程
  ↓
downloadToFile() 檢測到 signal.aborted
  ↓
拋出 AbortError
  ↓
catch 塊捕獲錯誤
  ├─ 檢查 error.message.includes('aborted')
  ├─ 日誌記錄：「下載已停止: [檔案名稱]」⚠️
  └─ 狀態文本：「下載已停止」
  ↓
finally 塊清理
  ├─ currentAbortController = null
  └─ 禁用「停止下載」按鈕
```

### 場景 C: 保存對話框被取消
```
瀏覽器彈出「另存新檔」對話框
  ↓
用戶點擊「取消」
  ↓
File System Access API 拋出 AbortError ('cancelled')
  ↓
catch 塊捕獲
  ├─ error.message.includes('cancelled')
  ├─ 日誌記錄：「保存已取消」ℹ️
  ├─ 狀態文本：「準備中...」
  └─ 隱藏下載卡片
```

### 場景 D: 下載失敗（USB 錯誤、設備錯誤等）
```
下載過程中發生錯誤
  └─ USB 通信中斷
  └─ 設備返回 ERROR 響應
  └─ 超時或重試次數耗盡
  ↓
拋出自定義 Error 或 DOMException
  ↓
catch 塊捕獲
  ├─ 日誌記錄：「下載失敗: [錯誤信息]」❌
  └─ 狀態文本：「下載失敗」
  ↓
finally 塊清理
```

### 相關代碼
```javascript
try {
    log(`開始下載: ${file.name}`);

    await device.downloadToFile(file.rawName || file.name, file.size, null, {
        onProgress: (received, total) => {
            const percent = (received / total * 100).toFixed(1);
            progressFill.style.width = `${percent}%`;
            downloadStatus.textContent = `下載中: ${file.name} (${percent}%)`;
        },
        signal: currentAbortController.signal
    });

    log(`下載完成: ${file.name}`, 'success');
    downloadStatus.textContent = `下載完成: ${file.name}`;
} catch (error) {
    if (error.message.includes('aborted') || error.name === 'AbortError') {
        log(`下載已停止: ${file.name}`, 'warn');
        downloadStatus.textContent = `下載已停止`;
    } else if (error.message.includes('cancelled')) {
        log('保存已取消', 'info');
        downloadStatus.textContent = '準備中...';
        downloadCard.style.display = 'none';
    } else {
        log(`下載失敗: ${error.message}`, 'error');
        downloadStatus.textContent = `下載失敗`;
    }
} finally {
    currentAbortController = null;
    cancelDownloadBtn.disabled = true;
}
```

---

## 6. 內部下載方法詳解

### 方法簽名
```javascript
device.downloadToFile(filename, fileSize, fileHandle, options)
```

### 內部工作流

#### 第一步：前置準備
```
drainStaleData(timeout=100ms)
  └─ 清空 USB IN 緩衝區的殘留數據
  └─ 前次命令的回應可能仍在緩衝區中
  └─ 防止舊數據混入下載流
  └─ 若超時則保留 pendingTransfer 供後續使用
  ↓
發送 TRANSFER_FILE 命令
  └─ 將檔案名稱發送到設備
  └─ 可選：使用 null-terminated 檔名 (useNullTerminatorOnRetry=true)
```

#### 第二步：下載循環
```
while (received < fileSize) {
    
    // 讀取 USB 數據
    const { timedOut, result, pendingTransfer } = 
        await _transferInWithTimeout(pendingTransfer, readTimeoutMs)
    
    // 超時處理
    if (timedOut) {
        consecutiveTimeouts++
        if (consecutiveTimeouts >= maxConsecutiveTimeouts) {
            if (state === 'waiting' && startRetries < maxStartRetries) {
                // 重試下載
                await sendTransferCommand('retry')
            } else {
                throw new Error('Download timed out')
            }
        }
        continue
    }
    
    // 空讀取處理
    if (!result || result.data.byteLength === 0) {
        emptyCount++
        if (emptyCount >= maxEmptyReads) {
            if (state === 'waiting' && startRetries < maxStartRetries) {
                // 重試下載
                await sendTransferCommand('retry')
            } else {
                throw new Error(`Stalled: ${emptyCount} consecutive empty reads`)
            }
        }
        continue
    }
    
    // 解碼 USB 數據
    const { messages, remaining, isPartialPacket } = 
        PacketCodec.decodeAllWithRemainder(chunkData)
    
    // 處理有效協議消息
    for (const msg of messages) {
        if (!downloadStarted) downloadStarted = true
        
        if (msg.id === 0x8001) {  // ERROR 響應
            throw new Error(`Device error: ${msg.getBodyAsString()}`)
        }
        if (msg.id === 0x8000) continue  // ACK，略過
        if (msg.id !== RESPONSE_DATA) continue  // 非數據包，略過
        
        // 提取文件數據
        const data = msg.body.slice(0, fileSize - received)
        chunks.push(data)
        received += data.length
        onProgress(received, fileSize)  // 通知 UI
    }
    
    // 處理剩餘數據
    if (remaining.length > 0 && received < fileSize) {
        if (!downloadStarted) {
            if (messages.length === 0 && !isPartialPacket) {
                // 純原始文件數據（無協議包）
                downloadStarted = true
                const data = remaining.slice(0, fileSize - received)
                chunks.push(data)
                received += data.length
                onProgress(received, fileSize)
            }
            // 否則：預下載部分包 → 丟棄（防止 ghost packet）
        } else if (isPartialPacket) {
            // 真正的部分包 → 緩衝以待下一傳輸
            pendingBuffer = remaining
        } else {
            // 原始或完整包 → 直接提取數據
            const data = remaining.slice(0, fileSize - received)
            chunks.push(data)
            received += data.length
            onProgress(received, fileSize)
        }
    }
}
```

#### 第三步：數據驗證與校驗
```
PacketCodec.isValidPacketHeader() 驗證
  ├─ 檢查協議標頭 (0x12 0x34)
  ├─ 驗證命令 ID 範圍：0x01-0xFF 或 0x8000-0x80FF
  └─ 驗證 Body 長度：≤ 2MB（合理上限）
     └─ 拒絕含有虛假包頭的原始文件數據

isPartialPacket 旗標
  ├─ true: 緩衝（待下一傳輸完整）
  └─ false: 當作原始文件數據處理
```

#### 第四步：數據合併與輸出
```
讀取結束（received >= fileSize 或 USB 中斷）
  ↓
沖洗 pendingBuffer（若存在）
  ↓
合併所有 chunks
  └─ 創建最終 Uint8Array
  └─ 大小 = Math.min(received, fileSize)
  ↓
如使用 WritableStream (streamDownload)
  └─ 逐塊寫入流
else
  └─ 通過 File System Access API 寫入文件
  └─ 彈出「另存新檔」對話框
```

---

## 7. 可調參數

下載可配置的選項 (`DownloadOptions`)：

```javascript
device.downloadToFile(filename, fileSize, fileHandle, {
    // USB 讀取超時（毫秒）
    readTimeoutMs: 2000,
    
    // 連續超時次數上限（超過此值則重試或終止）
    maxConsecutiveTimeouts: 5,
    
    // 連續空讀次數上限（超過此值則重試或終止）
    maxEmptyReads: 3,
    
    // 整體下載停滯超時（毫秒，無進度超過此時間則重試）
    stallTimeoutMs: 15000,
    
    // 重試次數上限（下載未啟動時觸發重試）
    maxStartRetries: 1,
    
    // 首次嘗試是否使用 null-terminated 檔名
    nullTerminateFilename: false,
    
    // 重試時是否改用 null-terminated 檔名
    useNullTerminatorOnRetry: true,
    
    // 進度回調函數
    onProgress: (received, total) => { /* ... */ },
    
    // 取消信號（AbortSignal）
    signal: abortController.signal
})
```

---

## 8. 錯誤恢復與重試機制

### 觸發重試的場景

| 場景 | 條件 | 動作 |
|------|------|------|
| **下載前停滯** | `stallTimeoutMs` 內無數據 + state='waiting' | 重新發送命令，可嘗試 null-terminated |
| **連續超時** | `maxConsecutiveTimeouts` 次連續超時 | 同上 |
| **連續空讀** | `maxEmptyReads` 次連續空讀 | 同上 |

### 重試流程
```
檢測到停滯/超時/空讀
  ↓
檢查重試次數 < maxStartRetries
  ↓
清理狀態
  ├─ emptyCount = 0
  ├─ consecutiveTimeouts = 0
  ├─ pendingBuffer = 清空
  └─ firstTransferPending = null
  ↓
設定 useNullTerminator = true
  └─ 下次嘗試用 null-terminated 檔名
  ↓
重新發送 TRANSFER_FILE 命令
  ↓
重置進度計時器
  └─ lastProgressAt = Date.now()
  ↓
繼續下載循環
```

---

## 9. 完整下載流程圖

```
┌─────────────────────────────────────────┐
│    用戶點擊「下載」按鈕                  │
└──────────────┬──────────────────────────┘
               ↓
    ┌─────────────────────────────┐
    │ downloadFile(index)         │
    │ - 創建 AbortController      │
    │ - 顯示進度卡片              │
    └──────────────┬──────────────┘
                   ↓
    ┌─────────────────────────────┐
    │ device.downloadToFile()     │
    │ (內部方法)                  │
    └──────────────┬──────────────┘
                   ↓
    ┌─────────────────────────────┐
    │ drainStaleData()            │
    │ (清空 USB 緩衝區)           │
    └──────────────┬──────────────┘
                   ↓
    ┌─────────────────────────────┐
    │ 發送 TRANSFER_FILE 命令     │
    │ (檔案名稱)                  │
    └──────────────┬──────────────┘
                   ↓
        ┌──────────────────────┐
        │  下載循環開始         │ ◄─┐
        │  (while received     │   │
        │   < fileSize)        │   │
        └──────────┬───────────┘   │
                   ↓               │
    ┌─────────────────────────────┐ │
    │ 讀取 USB 數據               │ │
    │ _transferInWithTimeout()    │ │
    └──────────────┬──────────────┘ │
                   ↓                 │
    ┌─────────────────────────────┐ │
    │ 解碼數據塊                  │ │
    │ PacketCodec.              │ │
    │ decodeAllWithRemainder()   │ │
    └──────────────┬──────────────┘ │
                   ↓                 │
    ┌─────────────────────────────┐ │
    │ 驗證協議包頭                │ │
    │ isValidPacketHeader()      │ │
    └──────────────┬──────────────┘ │
                   ↓                 │
    ┌─────────────────────────────┐ │
    │ 提取文件數據                │ │
    │ + 累計 received             │ │
    │ + 調用 onProgress()         │ │
    │   (更新 UI 進度)            │ │
    └──────────────┬──────────────┘ │
                   ↓                 │
    ┌─────────────────────────────┐ │
    │ 檢查是否完成/出錯/取消      │ │
    └──────────────┬──────────────┘ │
            │      ↓      │         │
            │  ┌───┴───┐  │         │
        繼續│  │ 完成？  │  │ 下一循環
            │  └───┬───┘  │         │
            │      ↓      ↓         │
            │     是     否 ├────────┘
            │      ↓
    ┌───────────────────────────────┐
    │ 合併 chunks 並輸出            │
    │ (寫入文件或流)                │
    └───────────────┬───────────────┘
                    ↓
    ┌─────────────────────────────┐
    │ 最終結果返回至 downloadFile()│
    └──────────────┬──────────────┘
                   ↓
    ┌─────────────────────────────┐
    │ 成功: 日誌記錄「下載完成」   │
    │ 失敗: 日誌記錄「下載失敗」   │
    │ 取消: 日誌記錄「下載已停止」 │
    └──────────────┬──────────────┘
                   ↓
    ┌─────────────────────────────┐
    │ 更新 UI 狀態                 │
    │ - 隱藏/更新進度卡片         │
    │ - 禁用「停止下載」按鈕       │
    └─────────────────────────────┘
```

---

## 10. 核心特性總結

### 🛡️ 可靠性保障
- **USB 數據清理**：下載前自動 drain 殘留，防止舊數據混入
- **智能包頭驗證**：檢驗 Command ID 和 Body 長度，避免誤判
- **數據正確性**：對數據包進行完整性檢查，cap at fileSize
- **容錯重試**：遇到超時/空讀可自動重試（可設定 null-terminated 嘗試）

### ⚡ 性能優化
- **實時進度反饋**：通過 onProgress 回調，提供平滑 UI 更新
- **流式下載選項**：streamDownload() 支持大文件不佔記憶體
- **異步非阻塞**：充分利用 async/await，UI 不會卡頓

### 🎛️ 用戶控制
- **可中斷下載**：AbortController 支持用戶隨時停止
- **進度可見**：實時進度條和百分比顯示
- **友好的錯誤提示**：分類顯示成功/警告/錯誤信息

### 🌐 跨瀏覽器相容
- **WebUSB API**：Chrome、Edge、Opera 支持
- **File System Access API**：現代瀏覽器的檔案保存
- **優雅降級**：無支持時提供清晰的錯誤信息

---

## 11. 常見問題排查

### Q: 為什麼第一次下載容易卡住？
**A:** 前次命令的回應殘留在 USB 緩衝區。解決：`drainStaleData()` 在下載前清空。

### Q: 為什麼下載到一半停止？
**A:** 可能原因：
- USB 超時 → 調高 `readTimeoutMs`
- 設備無回應 → 嘗試 `useNullTerminatorOnRetry: true`
- 檔案損壞 → 檢查設備端檔案完整性

### Q: 如何下載大文件而不爆炸記憶體？
**A:** 使用 `streamDownload()` 代替 `downloadToFile()`，數據逐塊寫入流。

### Q: 下載被中斷後如何恢復？
**A:** 目前版本不支持斷點續傳，需要重新開始下載。

### Q: 為什麼 UI 顯示進度卡在 99%？
**A:** 通常是最後 1% 的 pendingBuffer 沖洗延遲。等待完成信號。
