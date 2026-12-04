const { chromium } = require('playwright');
const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');

/**
 * Launch Microsoft Edge if available, otherwise fall back to Playwright Chromium
 */
async function launchBrowser({ headless = false, slowMo = 300 } = {}) {
  const args = [
    '--disable-save-password-bubble',
    '--disable-autofill',
    '--no-default-browser-check',
    '--no-first-run',
    '--start-maximized',
  ];

  try {
    return await chromium.launch({
      channel: 'msedge',
      headless,
      slowMo,
      args: [
        ...args,
        '--disable-features=msImplicitSignin,msEdgeIdentitySignIn',
      ],
    });
  } catch (_) {
    return await chromium.launch({
      headless,
      slowMo,
      args,
    });
  }
}

/**
 * Create a browser context (with optional auth storageState) and default page
 */
async function createContextAndPage(browser, authFilePath, timeoutMs = 60000) {
  const hasAuth = authFilePath && fs.existsSync(authFilePath);
  const context = await browser.newContext({
    viewport: null,
    storageState: hasAuth ? authFilePath : undefined,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(timeoutMs);
  return { context, page, hasAuth };
}

/**
 * Open a local HTML report in the system default browser
 */
function openHtmlInBrowser(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return;
  const cmd = process.platform === 'win32'
    ? `start "" "${filePath}"`
    : process.platform === 'darwin'
      ? `open "${filePath}"`
      : `xdg-open "${filePath}"`;
  exec(cmd, () => {});
}

module.exports = {
  launchBrowser,
  createContextAndPage,
  openHtmlInBrowser,
};
