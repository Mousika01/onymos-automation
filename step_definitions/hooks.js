const { Before, After, BeforeAll, AfterAll, setDefaultTimeout } = require('@cucumber/cucumber');
const path = require('path');
const { launchBrowser, createContextAndPage } = require('../utils/browserHelper');
require('dotenv').config();

setDefaultTimeout(120 * 1000);

let browser;

BeforeAll(async function () {
  browser = await launchBrowser({
    headless: process.env.HEADED === 'false',
    slowMo: Number(process.env.SLOW_MO) || 300,
  });
});

Before(async function (scenario) {
  console.log(`\n[SCENARIO STARTED] ${scenario.pickle.name}`);
  const authFile = path.resolve(__dirname, '../auth.json');
  const { context, page } = await createContextAndPage(browser, authFile, 60000);
  this.context = context;
  this.page = page;
});

After(async function (scenario) {
  const status = scenario.result?.status || 'UNKNOWN';
  console.log(`[SCENARIO FINISHED] ${scenario.pickle.name} -> Status: ${status}`);

  await this.page.close();
  await this.context.close();
});

AfterAll(async function () {
  console.log('[EXECUTION COMPLETED] All scenarios processed.');
  if (browser) {
    await browser.close();
  }
});
