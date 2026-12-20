import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sourceDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(sourceDir, '..');

function getLocalIsoDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

async function launchBrowser() {
  // Prefer bundled Playwright Chromium; fall back to installed Chrome/Edge on Windows if not yet downloaded
  try {
    return await chromium.launch({ headless: true });
  } catch {
    for (const channel of ['chrome', 'msedge']) {
      try {
        return await chromium.launch({ headless: true, channel });
      } catch {
        // Try next available browser channel
      }
    }
    throw new Error(
      'Could not launch Chromium, Chrome, or Edge. Run `npx playwright install chromium` inside source/.',
    );
  }
}

async function main() {
  const dateIso = getLocalIsoDate();
  const mainOutDir = path.join(repoRoot, 'result', dateIso, 'main');
  const appOutDir = path.join(repoRoot, 'result', dateIso, 'app');

  fs.rmSync(mainOutDir, { recursive: true, force: true });
  fs.rmSync(appOutDir, { recursive: true, force: true });
  fs.mkdirSync(mainOutDir, { recursive: true });
  fs.mkdirSync(appOutDir, { recursive: true });

  const port = 4173;
  const baseUrl = `http://127.0.0.1:${port}`;
  const viteBin = path.join(sourceDir, 'node_modules', 'vite', 'bin', 'vite.js');

  const server = spawn(process.execPath, [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: sourceDir,
    stdio: 'pipe',
  });

  let browser;
  try {
    await waitForServer(baseUrl);
    browser = await launchBrowser();

    const context = await browser.newContext({
      viewport: { width: 430, height: 932 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();

    // 1. Main Launcher Page (1 screenshot in result/{date-iso}/main/)
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.getByText('Mxx Apps').first().waitFor({ state: 'visible' });
    const mainShot = path.join(mainOutDir, '01-main-launcher.png');
    await page.screenshot({ path: mainShot, fullPage: true });
    console.log(`Saved: ${mainShot}`);

    // 2. Open Tic-Tac-Toe mini-app (up to 5 key screenshots in result/{date-iso}/app/)
    await page.getByRole('link', { name: /Tic-Tac-Toe/i }).click();
    await page.getByRole('grid', { name: 'Tic-Tac-Toe board' }).waitFor({ state: 'visible' });
    const shot1 = path.join(appOutDir, '01-tic-tac-toe-initial.png');
    await page.screenshot({ path: shot1, fullPage: true });
    console.log(`Saved: ${shot1}`);

    // Play mid-game moves: X(1), O(4), X(2), O(5)
    await page.getByRole('button', { name: /^Cell 1,/ }).click();
    await page.getByRole('button', { name: /^Cell 4,/ }).click();
    await page.getByRole('button', { name: /^Cell 2,/ }).click();
    await page.getByRole('button', { name: /^Cell 5,/ }).click();
    const shot2 = path.join(appOutDir, '02-tic-tac-toe-midgame.png');
    await page.screenshot({ path: shot2, fullPage: true });
    console.log(`Saved: ${shot2}`);

    // Winning move: X(3) wins top row
    await page.getByRole('button', { name: /^Cell 3,/ }).click();
    await page.getByText('Player X wins!').waitFor({ state: 'visible' });
    await page.waitForTimeout(250);
    const shot3 = path.join(appOutDir, '03-tic-tac-toe-win.png');
    await page.screenshot({ path: shot3, fullPage: true });
    console.log(`Saved: ${shot3}`);

    // Reload to prove local IndexedDB scoreboard persists
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('grid', { name: 'Tic-Tac-Toe board' }).waitFor({ state: 'visible' });
    await page.waitForTimeout(300);
    const shot4 = path.join(appOutDir, '04-tic-tac-toe-persisted.png');
    await page.screenshot({ path: shot4, fullPage: true });
    console.log(`Saved: ${shot4}`);

    console.log(`\nVisual verification passed! Screenshots saved under result/${dateIso}/`);
  } finally {
    if (browser) {
      await browser.close();
    }
    server.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
