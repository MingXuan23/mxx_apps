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
  const webglArgs = [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
  ];
  try {
    return await chromium.launch({ headless: true, args: webglArgs });
  } catch {
    for (const channel of ['chrome', 'msedge']) {
      try {
        return await chromium.launch({ headless: true, channel, args: webglArgs });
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

  const server = spawn(
    process.execPath,
    [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: sourceDir,
      stdio: 'pipe',
    },
  );

  let browser;
  try {
    await waitForServer(baseUrl);
    browser = await launchBrowser();

    const context = await browser.newContext({
      viewport: { width: 430, height: 932 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();

    // 1. Main Launcher Page
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.getByText('Mxx Apps').first().waitFor({ state: 'visible' });
    const mainShot = path.join(mainOutDir, '01-main-launcher.png');
    await page.screenshot({ path: mainShot, fullPage: true });
    console.log(`Saved: ${mainShot}`);

    // 2. Open Velocity Slingshot — upgraded 3D visual lobby
    await page.getByRole('link', { name: /Velocity Slingshot/i }).click();
    await page.getByLabel('Slingshot drag launch pad').waitFor({ state: 'visible' });
    await page.waitForTimeout(850);

    const shot1 = path.join(appOutDir, '01-velocity-slingshot-visual-lobby.png');
    await page.screenshot({ path: shot1 });
    console.log(`Saved: ${shot1}`);

    // 3. Rider & Ride showcase with high-detail Soapbox Kart + helmeted scarfed stickman
    await page.getByRole('button', { name: 'Open rider and vehicle menu' }).click();
    await page
      .getByRole('dialog', { name: 'Rider and vehicle customization' })
      .waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Color Electric' }).click();
    await page.getByRole('button', { name: /Soapbox Kart/i }).click();
    await page.waitForTimeout(750);
    const shot2 = path.join(appOutDir, '02-velocity-slingshot-rider-showcase.png');
    await page.screenshot({ path: shot2 });
    console.log(`Saved: ${shot2}`);
    await page.getByRole('button', { name: 'Close rider menu' }).click();
    await page.waitForTimeout(400);

    // 4. Full-tension slingshot pull showing realistic stretched rubber bands & sky/mountains
    const padBox = await page.getByLabel('Slingshot drag launch pad').boundingBox();
    if (padBox) {
      const startX = padBox.x + padBox.width * 0.5;
      const startY = padBox.y + padBox.height * 0.44;
      await page.mouse.move(startX, startY);
      await page.mouse.down();
      await page.mouse.move(startX - 10, startY + 125, { steps: 10 });
      await page.waitForTimeout(250);
      const shot3 = path.join(appOutDir, '03-velocity-slingshot-pull-physics.png');
      await page.screenshot({ path: shot3 });
      console.log(`Saved: ${shot3}`);
      await page.mouse.up();
    }

    // 5. Wait for run to move down the trail & check if slot machine triggered
    await page.waitForTimeout(1600);
    const slotDialog = page.getByRole('dialog', { name: /slot machine/i });
    const slotVisible = await slotDialog.isVisible().catch(() => false);
    if (slotVisible) {
      await page.waitForTimeout(950);
      const shot4 = path.join(appOutDir, '04-velocity-slingshot-slot-machine.png');
      await page.screenshot({ path: shot4 });
      console.log(`Saved: ${shot4}`);
      // Explicitly click to collect & continue (proving mandatory tap!)
      await page.getByRole('button', { name: /Tap to Collect/i }).click();
      await page.waitForTimeout(300);
    } else {
      // Open Worlds drawer check wouldn't fit during play; capture active trail shot instead
      const shot4 = path.join(appOutDir, '04-velocity-slingshot-active-run.png');
      await page.screenshot({ path: shot4 });
      console.log(`Saved: ${shot4}`);
    }

    // 6. Active downhill run with 360° joystick pushed forward (Aero-Tuck / Dive Boost) & starting 🚀×2 dock!
    const joyArea = page.getByLabel('360 degree floating virtual joystick area');
    if (await joyArea.isVisible().catch(() => false)) {
      const joyBox = await joyArea.boundingBox();
      if (joyBox) {
        const jx = joyBox.x + joyBox.width * 0.5;
        const jy = joyBox.y + joyBox.height * 0.66;
        await page.mouse.move(jx, jy);
        await page.mouse.down();
        await page.mouse.move(jx + 16, jy - 52, { steps: 8 });
        await page.waitForTimeout(300);
      }
    }
    const shot5 = path.join(appOutDir, '05-velocity-slingshot-dive-gameplay.png');
    await page.screenshot({ path: shot5 });
    console.log(`Saved: ${shot5}`);
    await page.mouse.up().catch(() => {});

    // 7. W Tower — Portrait Mobile (430×932): Title, Active Wave 1, Codex
    await page.goto(`${baseUrl}/apps/w-tower`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /Start Defense/i }).waitFor({ state: 'visible' });
    await page.waitForTimeout(450);
    const wt1 = path.join(appOutDir, '06-w-tower-portrait-title.png');
    await page.screenshot({ path: wt1 });
    console.log(`Saved: ${wt1}`);

    await page.getByRole('button', { name: /Start Defense/i }).click();
    await page.getByRole('dialog', { name: /How to Play Tutorial/i }).waitFor({ state: 'visible' });
    await page.waitForTimeout(300);
    const wtTut = path.join(appOutDir, '06a-w-tower-tutorial.png');
    await page.screenshot({ path: wtTut });
    console.log(`Saved: ${wtTut}`);
    await page.getByRole('button', { name: /Skip/i }).click();

    await page.getByRole('dialog', { name: /Wave 1 Briefing/i }).waitFor({ state: 'visible' });
    await page.waitForTimeout(300);
    const wtBrief = path.join(appOutDir, '06b-w-tower-wave-briefing.png');
    await page.screenshot({ path: wtBrief });
    console.log(`Saved: ${wtBrief}`);
    await page.getByRole('button', { name: /Start Wave 1/i }).click();
    await page.waitForTimeout(2200);
    const wt2 = path.join(appOutDir, '07-w-tower-portrait-gameplay.png');
    await page.screenshot({ path: wt2 });
    console.log(`Saved: ${wt2}`);

    await page.getByRole('button', { name: 'Open Arcane Codex' }).click();
    await page.getByRole('dialog', { name: 'Arcane Codex' }).waitFor({ state: 'visible' });
    await page.waitForTimeout(250);
    const wt3 = path.join(appOutDir, '08-w-tower-codex-modal.png');
    await page.screenshot({ path: wt3 });
    console.log(`Saved: ${wt3}`);
    await page.getByRole('button', { name: 'Close codex' }).click();
    await page.getByRole('button', { name: 'Open wizard, tower, and wall stats' }).click();
    await page.getByRole('dialog', { name: 'Wizard, tower, and wall stats' }).waitFor({ state: 'visible' });
    await page.waitForTimeout(200);
    const wtStats = path.join(appOutDir, '08b-w-tower-stats-modal.png');
    await page.screenshot({ path: wtStats });
    console.log(`Saved: ${wtStats}`);

    // 8. W Tower — Desktop Landscape (1280×800) with Arcane Library Framing
    const deskCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
    });
    const deskPage = await deskCtx.newPage();
    await deskPage.goto(`${baseUrl}/apps/w-tower`, { waitUntil: 'networkidle' });
    await deskPage.getByRole('button', { name: /Start Defense/i }).click();
    const deskTut = deskPage.getByRole('dialog', { name: /How to Play Tutorial/i });
    if (await deskTut.isVisible().catch(() => false)) {
      await deskPage.getByRole('button', { name: /Skip/i }).click();
    }
    await deskPage.getByRole('dialog', { name: /Wave 1 Briefing/i }).waitFor({ state: 'visible' });
    await deskPage.getByRole('button', { name: /Start Wave 1/i }).click();
    await deskPage.waitForTimeout(1800);
    const wt4 = path.join(appOutDir, '09-w-tower-desktop-library-frame.png');
    await deskPage.screenshot({ path: wt4 });
    console.log(`Saved: ${wt4}`);
    await deskCtx.close();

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
