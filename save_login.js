/**
 * save_login.js — DocKnow Session Setup
 * =========================================
 * Run this ONCE to save your Microsoft login session.
 * Edge will open, you complete login (including Authenticator),
 * and the script will automatically detect the DocKnow dashboard.
 *
 * Usage: npm run setup
 */

const { chromium } = require('playwright');
const path = require('path');

const SESSION_FILE = path.join(__dirname, 'auth.json');
const APP_URL = 'https://demo-docknow.onymos.net/';

(async () => {
  console.log('============================================================');
  console.log('  DocKnow — Login Session Setup');
  console.log('============================================================');
  console.log('');
  console.log('  1. Microsoft Edge is opening.');
  console.log('  2. Click "Sign in with Microsoft" and sign in.');
  console.log('  3. Approve the prompt on your Microsoft Authenticator phone app.');
  console.log('  4. The script will wait until you are BACK on the DocKnow');
  console.log('     dashboard before saving the session.');
  console.log('------------------------------------------------------------');

  let browser;
  try {
    browser = await chromium.launch({
      channel: 'msedge',
      headless: false,
      slowMo: 200,
      args: ['--start-maximized']
    });
  } catch (_) {
    browser = await chromium.launch({
      headless: false,
      slowMo: 200,
      args: ['--start-maximized']
    });
  }

  const context = await browser.newContext({ viewport: null });
  const page = await context.newPage();

  console.log('  Opening DocKnow in Edge...');
  await page.goto(APP_URL, { waitUntil: 'load', timeout: 60000 });

  console.log('  Waiting for you to complete Microsoft sign-in and Authenticator approval...');

  try {
    // Wait until the browser returns to demo-docknow.onymos.net AND dashboard elements exist
    await page.waitForFunction(() => {
      const isDocKnow = window.location.hostname.includes('demo-docknow.onymos.net');
      const isNotLogin = !document.body.innerText.includes('Sign in to your account');
      const hasDashboard = document.body.innerText.includes('Document Center') ||
                           document.body.innerText.includes('Create New') ||
                           document.body.innerText.includes('Metrics Dashboard');
      return isDocKnow && isNotLogin && hasDashboard;
    }, { timeout: 300000, polling: 1000 });

    console.log('');
    console.log('  [OK] DocKnow Dashboard successfully reached!');
    console.log('  Saving login session...');

    // Wait 4 seconds for all cookies, local storage, and session tokens to fully settle
    await page.waitForTimeout(4000);

    // Save session state to file
    await context.storageState({ path: SESSION_FILE });

    console.log('');
    console.log('============================================================');
    console.log('  SUCCESS: Login session saved successfully!');
    console.log(`  File: ${SESSION_FILE}`);
    console.log('');
    console.log('  You can now run the automation anytime:');
    console.log('  > npm start');
    console.log('============================================================');

    console.log('\n  Closing Edge browser in 4 seconds...');
    await page.waitForTimeout(4000);
    await browser.close();
    console.log('  Done.');

  } catch (err) {
    if (err.message.includes('closed') || err.message.includes('Target page')) {
      console.error('\n  NOTICE: Browser was closed before reaching the dashboard.');
      console.error('  Please run "npm run setup" again and keep the window open until you see the DocKnow dashboard.');
    } else {
      console.error(`\n  ERROR: ${err.message}`);
    }
  }
})();
