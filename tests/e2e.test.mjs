import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const bcrypt = require('../server/node_modules/bcryptjs');
const { MongoMemoryReplSet } = require('../server/node_modules/mongodb-memory-server');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'isolated_e2e_jwt_secret_key_2026';
process.env.ALLOWED_EMAIL_DOMAINS = '';

const app = require('../server/app');
const { connectDB, disconnectDB } = require('../server/config/db');
const { User } = require('../server/models');

const VALID_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
};

function findChromiumExecutable() {
  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) {
    const pwRoot = path.join(localAppData, 'ms-playwright');
    if (fs.existsSync(pwRoot)) {
      const dirs = fs.readdirSync(pwRoot).filter((d) => d.startsWith('chromium-'));
      for (const dir of dirs) {
        const exe = path.join(pwRoot, dir, 'chrome-win64', 'chrome.exe');
        if (fs.existsSync(exe)) return exe;
      }
    }
  }
  const systemCandidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  return systemCandidates.find((p) => fs.existsSync(p));
}

describe('Student Hub — Playwright End-to-End Browser Suite', () => {
  let memServer;
  let apiServer;
  let webServer;
  let browser;
  let baseUrl = '';
  let testPngPath = '';

  before(async () => {
    memServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await connectDB(memServer.getUri());

    // Create an admin account directly in isolated test DB
    const adminHash = await bcrypt.hash('AdminPass!2026', 10);
    await User.create({
      email: 'e2e.admin@college.edu',
      passwordHash: adminHash,
      name: 'E2E Admin',
      username: 'e2e_admin',
      role: 'admin',
      department: 'Administration',
    });

    apiServer = await new Promise((resolve) => {
      const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
    });
    const apiPort = apiServer.address().port;

    const distDir = path.resolve('client/dist');
    webServer = await new Promise((resolve) => {
      const srv = http.createServer((req, res) => {
        if (req.url.startsWith('/api') || req.url.startsWith('/uploads')) {
          const proxyReq = http.request(
            {
              hostname: '127.0.0.1',
              port: apiPort,
              path: req.url,
              method: req.method,
              headers: req.headers,
            },
            (proxyRes) => {
              res.writeHead(proxyRes.statusCode, proxyRes.headers);
              proxyRes.pipe(res);
            }
          );
          req.pipe(proxyReq);
          return;
        }

        const cleanUrl = req.url.split('?')[0];
        let filePath = path.join(distDir, cleanUrl === '/' ? 'index.html' : cleanUrl);
        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          filePath = path.join(distDir, 'index.html');
        }
        const ext = path.extname(filePath);
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        fs.createReadStream(filePath).pipe(res);
      });
      srv.listen(0, '127.0.0.1', () => resolve(srv));
    });

    baseUrl = `http://127.0.0.1:${webServer.address().port}`;
    testPngPath = path.join(os.tmpdir(), 'e2e-test-item.png');
    fs.writeFileSync(testPngPath, VALID_PNG_BUFFER);

    const executablePath = findChromiumExecutable();
    browser = await chromium.launch({ headless: true, executablePath });
  });

  after(async () => {
    if (browser) await browser.close();
    if (webServer) webServer.close();
    if (apiServer) apiServer.close();
    if (testPngPath && fs.existsSync(testPngPath)) fs.unlinkSync(testPngPath);
    await disconnectDB();
    if (memServer) await memServer.stop();
  });

  it('should enforce dark mode, remove Library, and complete full buyer-seller-notification-admin workflow across desktop & mobile', async () => {
    const consoleErrors = [];

    // 1. Seller Context (Desktop 1280x800, dark system color scheme)
    const sellerCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      colorScheme: 'dark',
    });
    const sellerPage = await sellerCtx.newPage();
    sellerPage.on('pageerror', (err) => consoleErrors.push(err.message));

    await sellerPage.goto(baseUrl, { waitUntil: 'networkidle' });

    // Verify Dark Mode background (#0B0D12 -> rgb(11, 13, 18))
    const bgColor = await sellerPage.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.equal(bgColor, 'rgb(11, 13, 18)');

    // Toggle to Light Mode (#F8FAFC -> rgb(248, 250, 252)) and verify persistence across reload
    await sellerPage.getByTestId('theme-toggle-btn').click();
    const lightBg = await sellerPage.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.equal(lightBg, 'rgb(248, 250, 252)');
    await sellerPage.reload({ waitUntil: 'networkidle' });
    const lightBgAfterReload = await sellerPage.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.equal(lightBgAfterReload, 'rgb(248, 250, 252)');
    // Switch back to Dark Mode
    await sellerPage.getByTestId('theme-toggle-btn').click();
    const darkBgAgain = await sellerPage.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.equal(darkBgAgain, 'rgb(11, 13, 18)');

    // Register Seller
    await sellerPage.getByRole('button', { name: /Don't have an account\? Create one/i }).click();
    await sellerPage.locator('#student-email').fill('seller.e2e@college.edu');
    await sellerPage.locator('#student-password').fill('Password123!');
    await sellerPage.locator('#student-name').fill('Seller E2E');
    await sellerPage.locator('#student-username').fill('seller_e2e');
    await sellerPage.getByRole('button', { name: /Create Student Account/i }).click();

    await sellerPage.waitForURL('**/setup');
    await sellerPage.getByRole('button', { name: /Continue to Campus Hub/i }).click();
    await sellerPage.waitForURL('**/app/home');

    // Verify simplified sidebar navigation & absence of Library
    const navText = await sellerPage.locator('nav[aria-label="Primary Navigation"]').innerText();
    assert.ok(navText.includes('Home'));
    assert.ok(navText.includes('Directory'));
    assert.ok(navText.includes('Marketplace'));
    assert.ok(navText.includes('AI Assistant'));
    assert.ok(navText.includes('Saved Posts'));
    assert.ok(navText.includes('Notifications'));
    assert.ok(navText.includes('Profile'));
    assert.ok(navText.includes('Settings'));
    assert.ok(!navText.includes('Library'));
    assert.ok(!navText.includes('My Listings'));

    // Home IS the Campus Feed
    await sellerPage.getByRole('heading', { name: 'Campus Feed' }).waitFor({ state: 'visible' });

    // Seller creates a listing
    await sellerPage.goto(`${baseUrl}/app/marketplace`, { waitUntil: 'networkidle' });
    await sellerPage.getByTestId('sell-item-btn').click();
    await sellerPage.locator('#sell-title').fill('E2E Scientific Calculator');
    await sellerPage.locator('#sell-price').fill('450');
    await sellerPage.locator('#sell-desc').fill('Mint condition Casio fx-991EX');
    await sellerPage.locator('#sell-images').setInputFiles(testPngPath);
    await sellerPage.getByRole('button', { name: /Publish Listing/i }).click();

    await sellerPage.getByText('E2E Scientific Calculator').first().waitFor({ state: 'visible' });

    // Verify GridFS image URL rendered and loaded
    await sellerPage.waitForFunction(() => {
      const imgs = Array.from(document.querySelectorAll('img'));
      return imgs.some((img) => img.getAttribute('src')?.startsWith('/api/images/') && img.complete && img.naturalWidth > 0);
    });

    // 2. Buyer Context (Mobile 390x844)
    const buyerCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const buyerPage = await buyerCtx.newPage();
    buyerPage.on('pageerror', (err) => consoleErrors.push(err.message));

    await buyerPage.goto(baseUrl, { waitUntil: 'networkidle' });
    await buyerPage.getByRole('button', { name: /Don't have an account\? Create one/i }).click();
    await buyerPage.locator('#student-email').fill('buyer.e2e@college.edu');
    await buyerPage.locator('#student-password').fill('Password123!');
    await buyerPage.locator('#student-name').fill('Buyer E2E');
    await buyerPage.locator('#student-username').fill('buyer_e2e');
    await buyerPage.getByRole('button', { name: /Create Student Account/i }).click();
    await buyerPage.waitForURL('**/setup');
    await buyerPage.getByRole('button', { name: /Continue to Campus Hub/i }).click();
    await buyerPage.waitForURL('**/app/home');

    // Mobile menu opens cleanly
    await buyerPage.getByRole('button', { name: /Open navigation menu/i }).click();
    await buyerPage.locator('#mobile-nav-drawer').getByText('Marketplace').click();
    await buyerPage.waitForURL('**/app/marketplace');

    // Buyer requests to buy item
    await buyerPage.getByText('E2E Scientific Calculator').first().waitFor({ state: 'visible' });
    await buyerPage.getByRole('button', { name: /Request to Buy/i }).first().click();
    await buyerPage.getByPlaceholder(/Optional note to seller/i).fill('Can meet at Main Gate!');
    await buyerPage.getByRole('button', { name: /Submit Request/i }).click();

    // 3. Seller sees notification bell badge & marketplace pending-request badge & requests tab badge
    await sellerPage.reload({ waitUntil: 'networkidle' });
    await sellerPage.getByTestId('notification-bell-badge').waitFor({ state: 'visible' });
    assert.equal(await sellerPage.getByTestId('notification-bell-badge').innerText(), '1');
    assert.equal(await sellerPage.getByTestId('nav-marketplace-badge').innerText(), '1');

    await sellerPage.getByTestId('tab-marketplace-requests').click();
    assert.equal(await sellerPage.getByTestId('requests-tab-badge').innerText(), '1');

    // Seller accepts request -> Transactions tab opens with active chat
    await sellerPage.getByRole('button', { name: /Accept & Open Chat/i }).first().click();
    await sellerPage.getByPlaceholder(/Coordinate campus handover/i).waitFor({ state: 'visible' });

    // Seller sends message in transaction chat
    await sellerPage.getByPlaceholder(/Coordinate campus handover/i).fill('Sure, see you at 4 PM!');
    await sellerPage.getByRole('button', { name: /^Send$/i }).click();
    await sellerPage.getByText('Sure, see you at 4 PM!').waitFor({ state: 'visible' });

    // Buyer opens Transactions tab and sees Seller's message & replies
    await buyerPage.getByTestId('tab-marketplace-transactions').click();
    await buyerPage.getByText('Sure, see you at 4 PM!').waitFor({ state: 'visible' });
    await buyerPage.getByPlaceholder(/Coordinate campus handover/i).fill('Confirmed, thanks!');
    await buyerPage.getByRole('button', { name: /^Send$/i }).click();
    await buyerPage.getByText('Confirmed, thanks!').waitFor({ state: 'visible' });

    // Seller completes transaction -> chat becomes read-only
    await sellerPage.getByRole('button', { name: /Complete Transaction/i }).click();
    await sellerPage.getByRole('button', { name: /Mark Completed/i }).click();
    await sellerPage.getByText(/This transaction conversation is read-only/i).waitFor({ state: 'visible' });

    // 4. Admin Context (dark system color scheme)
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' });
    const adminPage = await adminCtx.newPage();
    adminPage.on('pageerror', (err) => consoleErrors.push(err.message));

    await adminPage.goto(baseUrl, { waitUntil: 'networkidle' });
    await adminPage.getByRole('button', { name: /Admin Portal/i }).click();
    await adminPage.locator('#admin-email').fill('e2e.admin@college.edu');
    await adminPage.locator('#admin-password').fill('AdminPass!2026');
    await adminPage.getByRole('button', { name: /Sign In as Admin/i }).click();

    await adminPage.waitForURL('**/app/admin');
    await adminPage.getByText('Campus Administration').waitFor({ state: 'visible' });
    await adminPage.getByText('Completed Transactions').waitFor({ state: 'visible' });

    // Verify Analytics tab has NO Daily Active Users graph and supports theme toggle
    await adminPage.getByRole('button', { name: 'Analytics' }).click();
    await adminPage.getByText('Student Registrations').waitFor({ state: 'visible' });
    const hasDau = await adminPage.getByText('Daily Active Users').count();
    assert.equal(hasDau, 0);
    await adminPage.getByTestId('theme-toggle-btn').click();
    assert.equal(await adminPage.evaluate(() => document.documentElement.getAttribute('data-theme')), 'light');

    await adminPage.getByRole('button', { name: 'Users' }).click();
    await adminPage.getByText('Seller E2E').waitFor({ state: 'visible' });

    await sellerCtx.close();
    await buyerCtx.close();
    await adminCtx.close();

    assert.deepEqual(consoleErrors, []);
  });
});
