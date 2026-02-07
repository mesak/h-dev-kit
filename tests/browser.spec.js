// @ts-check
import { test, expect } from '@playwright/test';

const DEMO_URL = '/examples/browser-demo.html';
const CHECK_URL = '/tests/browser-check.html';

// ─── Helper: collect console errors during a page visit ──────────
function collectConsoleErrors(page) {
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    errors.push(err.message);
  });
  return errors;
}

// ══════════════════════════════════════════════════════════════════
//  1. Module Loading
// ══════════════════════════════════════════════════════════════════
test.describe('Module Loading', () => {
  test('all ES module files load with HTTP 200', async ({ page }) => {
    const moduleRequests = [];
    page.on('response', (res) => {
      const url = res.url();
      if (url.endsWith('.js')) {
        moduleRequests.push({ url, status: res.status() });
      }
    });

    await page.goto(DEMO_URL, { waitUntil: 'networkidle' });

    // Ensure at least the main index.js + sub-modules loaded
    expect(moduleRequests.length).toBeGreaterThanOrEqual(10);

    const failed = moduleRequests.filter((r) => r.status !== 200);
    expect(failed, `Failed module requests: ${JSON.stringify(failed)}`).toHaveLength(0);
  });

  test('no JavaScript errors on page load', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto(DEMO_URL, { waitUntil: 'networkidle' });
    // Allow a short moment for any async errors
    await page.waitForTimeout(500);
    expect(errors, `Console errors:\n${errors.join('\n')}`).toHaveLength(0);
  });

  test('loading banner is hidden after module loads', async ({ page }) => {
    await page.goto(DEMO_URL, { waitUntil: 'networkidle' });
    const banner = page.locator('#loadingBanner');
    // The banner should be hidden (display: none) once module script runs
    await expect(banner).toBeHidden();
  });
});

// ══════════════════════════════════════════════════════════════════
//  2. UI Elements
// ══════════════════════════════════════════════════════════════════
test.describe('UI Elements', () => {
  test('connect / disconnect / refresh buttons exist', async ({ page }) => {
    await page.goto(DEMO_URL, { waitUntil: 'networkidle' });
    await expect(page.locator('#connectBtn')).toBeVisible();
    await expect(page.locator('#disconnectBtn')).toBeVisible();
    await expect(page.locator('#refreshBtn')).toBeVisible();
  });

  test('initial button states are correct', async ({ page }) => {
    await page.goto(DEMO_URL, { waitUntil: 'networkidle' });
    // Connect should be enabled (unless WebUSB unavailable — Chromium supports it)
    const connectDisabled = await page.locator('#connectBtn').getAttribute('disabled');
    // In Chromium headed mode WebUSB is available, but in headless it may not be.
    // At minimum, disconnect & refresh should be disabled.
    await expect(page.locator('#disconnectBtn')).toBeDisabled();
    await expect(page.locator('#refreshBtn')).toBeDisabled();
  });

  test('connection status shows "未連接"', async ({ page }) => {
    await page.goto(DEMO_URL, { waitUntil: 'networkidle' });
    const status = page.locator('#connectionStatus');
    await expect(status).toContainText('未連接');
    await expect(status).toHaveClass(/disconnected/);
  });

  test('file list shows placeholder', async ({ page }) => {
    await page.goto(DEMO_URL, { waitUntil: 'networkidle' });
    const fileList = page.locator('#fileList');
    await expect(fileList).toContainText('請先連接設備');
  });

  test('log output area exists and has welcome entry', async ({ page }) => {
    await page.goto(DEMO_URL, { waitUntil: 'networkidle' });
    const logOutput = page.locator('#logOutput');
    await expect(logOutput).toBeVisible();
    await expect(logOutput).toContainText('歡迎使用 HiDock Connector');
  });

  test('download card is initially hidden', async ({ page }) => {
    await page.goto(DEMO_URL, { waitUntil: 'networkidle' });
    await expect(page.locator('#downloadCard')).toBeHidden();
  });
});

// ══════════════════════════════════════════════════════════════════
//  3. SDK Startup Messages (logged by module script)
// ══════════════════════════════════════════════════════════════════
test.describe('SDK Startup', () => {
  test('log shows "SDK 模組載入成功"', async ({ page }) => {
    await page.goto(DEMO_URL, { waitUntil: 'networkidle' });
    const logOutput = page.locator('#logOutput');
    await expect(logOutput).toContainText('SDK 模組載入成功');
  });

  test('log shows Command IDs', async ({ page }) => {
    await page.goto(DEMO_URL, { waitUntil: 'networkidle' });
    const logOutput = page.locator('#logOutput');
    await expect(logOutput).toContainText('TRANSFER_FILE');
    await expect(logOutput).toContainText('LIST_FILES');
  });

  test('log shows WebUSB status', async ({ page }) => {
    await page.goto(DEMO_URL, { waitUntil: 'networkidle' });
    const logOutput = page.locator('#logOutput');
    // Either "WebUSB 可用" or "不支援 WebUSB" depending on context
    const text = await logOutput.textContent();
    expect(text).toMatch(/WebUSB/);
  });
});

// ══════════════════════════════════════════════════════════════════
//  4. Console output verification
// ══════════════════════════════════════════════════════════════════
test.describe('Console Output', () => {
  test('console mirrors log messages', async ({ page }) => {
    const consoleLogs = [];
    page.on('console', (msg) => {
      if (msg.type() === 'log') consoleLogs.push(msg.text());
    });

    await page.goto(DEMO_URL, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);

    const sdkLog = consoleLogs.find((m) => m.includes('SDK 模組載入成功'));
    expect(sdkLog, 'Expected console.log for SDK load').toBeDefined();
  });
});

// ══════════════════════════════════════════════════════════════════
//  5. Module exports (evaluate in page context)
// ══════════════════════════════════════════════════════════════════
test.describe('Module Exports', () => {
  test('can dynamically import src/index.js and access key exports', async ({ page }) => {
    await page.goto(DEMO_URL, { waitUntil: 'networkidle' });

    const result = await page.evaluate(async () => {
      const mod = await import('/src/index.js');
      return {
        hasHiNotes: typeof mod.HiNotes === 'function',
        hasDeviceManager: typeof mod.DeviceManager === 'function',
        hasCommand: typeof mod.Command === 'function',
        hasCOMMANDS: typeof mod.COMMANDS === 'object',
        hasFileListParser: typeof mod.FileListParser === 'function',
        hasLOG_LEVELS: typeof mod.LOG_LEVELS === 'object',
        hasProtocolMessage: typeof mod.ProtocolMessage === 'function',
        hasMessageBuffer: typeof mod.MessageBuffer === 'function',
        hasRESPONSE_CODES: typeof mod.RESPONSE_CODES === 'object',
        exportCount: Object.keys(mod).length,
      };
    });

    expect(result.hasHiNotes).toBe(true);
    expect(result.hasDeviceManager).toBe(true);
    expect(result.hasCommand).toBe(true);
    expect(result.hasCOMMANDS).toBe(true);
    expect(result.hasFileListParser).toBe(true);
    expect(result.hasLOG_LEVELS).toBe(true);
    expect(result.hasProtocolMessage).toBe(true);
    expect(result.hasMessageBuffer).toBe(true);
    expect(result.hasRESPONSE_CODES).toBe(true);
    expect(result.exportCount).toBeGreaterThanOrEqual(40);
  });

  test('ProtocolMessage roundtrip works in browser', async ({ page }) => {
    await page.goto(DEMO_URL, { waitUntil: 'networkidle' });

    const result = await page.evaluate(async () => {
      try {
        const mod = await import('/src/index.js');
        const { ProtocolMessage, COMMANDS } = mod;

        if (!ProtocolMessage) return { error: 'ProtocolMessage is undefined' };
        if (!COMMANDS) return { error: 'COMMANDS is undefined' };
        if (COMMANDS.QUERY_DEVICE_INFO === undefined) return { error: 'COMMANDS.QUERY_DEVICE_INFO is undefined' };

        const msg = new ProtocolMessage(COMMANDS.QUERY_DEVICE_INFO, 1, new Uint8Array([0xAA, 0xBB]));
        const buf = msg.serialize();
        const decoded = ProtocolMessage.deserialize(buf);

        if (!decoded) return { error: 'deserialize returned null', bufLen: buf.length, bufHex: Array.from(buf.slice(0, 20)).map(b => b.toString(16).padStart(2, '0')).join(' ') };

        return {
          ok: true,
          command: decoded.command,
          expectedCommand: COMMANDS.QUERY_DEVICE_INFO,
          sequence: decoded.sequence,
          body0: decoded.body[0],
          body1: decoded.body[1],
        };
      } catch (e) {
        return { error: e.message, stack: e.stack };
      }
    });

    expect(result.error, `Roundtrip error: ${JSON.stringify(result)}`).toBeUndefined();
    expect(result.ok).toBe(true);
    expect(result.command).toBe(result.expectedCommand);
    expect(result.sequence).toBe(1);
    expect(result.body0).toBe(0xAA);
    expect(result.body1).toBe(0xBB);
  });
});

// ══════════════════════════════════════════════════════════════════
//  6. Browser-check diagnostic page
// ══════════════════════════════════════════════════════════════════
test.describe('Browser Diagnostic Page', () => {
  test('browser-check.html runs without failures', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto(CHECK_URL, { waitUntil: 'networkidle' });
    // Wait for all async checks to complete
    await page.waitForTimeout(1000);

    // Check for the summary line
    const logDiv = page.locator('#log');
    const text = await logDiv.textContent();

    // Should have at least some ✅ lines
    expect(text).toContain('✅');

    // Should have no ❌ lines (failures)
    const failLines = (text?.match(/❌/g) || []).length;
    expect(failLines, `Found ${failLines} failure(s) in diagnostic:\n${text}`).toBe(0);

    // No console errors
    expect(errors, `Console errors:\n${errors.join('\n')}`).toHaveLength(0);
  });
});
