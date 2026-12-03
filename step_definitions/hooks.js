const { Before, After, BeforeAll, AfterAll, Status, setDefaultTimeout } = require('@cucumber/cucumber');
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

setDefaultTimeout(120 * 1000);

let browser;

BeforeAll(async function () {
  const isHeaded = process.env.HEADED !== 'false';
  const slowMo = Number(process.env.SLOW_MO) || 300;

  const launchArgs = [
    '--disable-save-password-bubble',
    '--disable-autofill',
    '--no-default-browser-check',
    '--no-first-run',
    '--start-maximized',
  ];
  try {
    browser = await chromium.launch({
      channel: 'msedge',
      headless: !isHeaded,
      slowMo: slowMo,
      args: launchArgs,
    });
  } catch (_) {
    browser = await chromium.launch({
      headless: !isHeaded,
      slowMo: slowMo,
      args: launchArgs,
    });
  }
});

Before(async function (scenario) {
  console.log(`\n[SCENARIO STARTED] ${scenario.pickle.name}`);

  const authFile = path.resolve(__dirname, '../auth.json');
  const hasAuth = fs.existsSync(authFile);

  this.context = await browser.newContext({
    viewport: null,
    storageState: hasAuth ? authFile : undefined,
  });

  this.page = await this.context.newPage();
  this.page.setDefaultTimeout(60000);
});

After(async function (scenario) {
  const status = scenario.result?.status || 'UNKNOWN';
  console.log(`[SCENARIO FINISHED] ${scenario.pickle.name} -> Status: ${status}`);

  if (scenario.result?.status === Status.FAILED) {
    const screenshotDir = path.resolve(__dirname, '../screenshots');
    if (!fs.existsSync(screenshotDir)) {
      fs.mkdirSync(screenshotDir, { recursive: true });
    }
    const screenshot = await this.page.screenshot({
      path: `screenshots/${Date.now()}_failed.png`,
      fullPage: true,
    });
    if (this.attach) this.attach(screenshot, 'image/png');
  }

  await this.page.close();
  await this.context.close();
});

AfterAll(async function () {
  console.log('[EXECUTION COMPLETED] All scenarios processed.');
  if (browser) {
    await browser.close();
  }
});
