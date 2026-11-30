/**
 * docknow_automation.js — DocKnow Playwright Automation
 * =======================================================
 * Uses Microsoft Edge browser and the exact same authentication
 * mechanism (auth.json) as the desktop "Playwright Automation" project.
 *
 * Flow:
 *   1. Check auth.json — if active, bypass login directly to DocKnow.
 *      If not active, execute automated Microsoft authentication and save auth.json.
 *   2. Ensure "North Valley Medical Center" is pinned via Settings -> Customizations -> + PIN FOLDERS.
 *   3. Open "North Valley Medical Center" in Document Center.
 *   4. Locate patient "Maddie Johnson" (excluding Commonwell) and click Analyze (Flare icon).
 *   5. Click "Digitize this Form".
 *   6. DO NOT click Magic Pen (AutoFixNormalOutlinedIcon).
 *   7. Extract all form data fields with IDs and all reference data.
 *   8. Save extracted records to form_data.json and reference_data.json.
 *
 * Usage: npm start
 */

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

// ─── Configuration ─────────────────────────────────────────────────────────────
const CONFIG = {
  url: process.env.BASE_URL || 'https://demo-docknow.onymos.net/',
  email: process.env.LOGIN_EMAIL || 'mousika.ganesan@piquota.com',
  password: process.env.LOGIN_PASSWORD || '2003@Trichy',
  folderName: 'North Valley Medical Center',
  patientName: 'Maddie Johnson',
  authFile: path.join(__dirname, 'auth.json'),
  slowMo: Number(process.env.SLOW_MO) || 300,
  headless: process.env.HEADED === 'false' ? true : false,
};

// ─── Logger ────────────────────────────────────────────────────────────────────
function logStep(step) {
  console.log('\n' + '='.repeat(65));
  console.log(`  ${step}`);
  console.log('='.repeat(65));
}

// ─── Login Handler (from Playwright Automation/pages/LoginPage.js) ────────────
async function handleLogin(page, context) {
  logStep('STEP 1 — Authenticate to DocKnow Portal');

  console.log(`[LOGIN] Navigating to: ${CONFIG.url}`);
  await page.goto(CONFIG.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(2000);

  const currentUrl = page.url();
  console.log(`[LOGIN] Current URL: ${currentUrl}`);

  // Check if dashboard is already visible via saved auth.json session
  const dashboardLocator = page.locator(':text("North Valley"), :text("Document Center"), :text("Home"), button:has-text("Create New")').first();
  const isDocKnowReady = await dashboardLocator.isVisible({ timeout: 6000 }).catch(() => false);
  const isMicrosoftPage = currentUrl.includes('login.microsoftonline.com') || currentUrl.includes('login.live.com');

  if (!isMicrosoftPage && isDocKnowReady) {
    console.log('[LOGIN] Already logged in to DocKnow with active auth.json session!');
    return;
  }

  // If on DocKnow landing page, click Microsoft Sign-In button
  if (!isMicrosoftPage) {
    const msBtn = page.locator('button:has-text("Microsoft"), :text("Sign in with Microsoft"), :text("Login with Microsoft"), button:has-text("Sign in")').first();
    const hasSignInBtn = await msBtn.isVisible({ timeout: 4000 }).catch(() => false);
    if (hasSignInBtn) {
      console.log('[LOGIN] Clicking Microsoft Sign-In button on landing page...');
      await msBtn.click();
      await page.waitForTimeout(2000);
    }
  }

  // Microsoft Login Locators
  const emailInput = page.locator('input[type="email"], input[name="loginfmt"], #i0116');
  const nextButton = page.locator('input[type="submit"], #idSIButton9, button:has-text("Next")');
  const passwordInput = page.locator('input[type="password"], input[name="passwd"], #i0118');
  const signInButton = page.locator('input[type="submit"], #idSIButton9, button:has-text("Sign in")');
  const staySignedInYes = page.locator('#idSIButton9, button:has-text("Yes"), input[value="Yes"]');

  console.log('[LOGIN] Entering Microsoft credentials...');

  // Enter Email
  try {
    await emailInput.waitFor({ state: 'visible', timeout: 15000 });
    await emailInput.fill(CONFIG.email);
    await nextButton.click();
    await page.waitForTimeout(1500);
  } catch (e) {
    console.log('[LOGIN] Email input skipped (may already be selected).');
  }

  // Enter Password
  try {
    await passwordInput.waitFor({ state: 'visible', timeout: 15000 });
    await passwordInput.fill(CONFIG.password);
    await signInButton.click();
    await page.waitForTimeout(1500);
  } catch (e) {
    console.log('[LOGIN] Password input skipped.');
  }

  // Handle "Stay signed in?" screen
  try {
    if (await staySignedInYes.first().isVisible({ timeout: 6000 }).catch(() => false)) {
      console.log('[LOGIN] Clicking Yes on Stay signed in prompt...');
      await staySignedInYes.first().click();
    }
  } catch (e) {}

  // Wait for redirect to DocKnow Dashboard
  console.log('[LOGIN] Waiting for DocKnow Dashboard to render...');
  await dashboardLocator.waitFor({ state: 'visible', timeout: 60000 });
  console.log('[LOGIN] Microsoft authentication successful!');

  // Save auth.json state
  await context.storageState({ path: CONFIG.authFile });
  console.log(`[LOGIN] Saved active session to: ${CONFIG.authFile}`);
}

// ─── Pin Folder Handler (from Playwright Automation/pages/SettingsPage.js) ─────
async function ensureFolderPinned(page) {
  logStep(`STEP 2 — Ensure "${CONFIG.folderName}" Folder is Pinned`);

  // Check if folder is already visible on Home
  const folderLocator = page.locator(`text="${CONFIG.folderName}"`).or(page.getByText('North Valley')).first();
  const isVisible = await folderLocator.isVisible({ timeout: 8000 }).catch(() => false);
  if (isVisible) {
    console.log(`[INFO] "${CONFIG.folderName}" folder is already pinned and visible on Home.`);
    return;
  }

  console.log('[ACTION] Folder not immediately visible on Home, navigating to Settings...');

  // Click Settings
  const settingsBtn = page.getByText('Settings').first();
  if (await settingsBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await settingsBtn.click();
    await page.waitForTimeout(2000);
  }

  // Check if a new tab opened for Settings
  const pages = page.context().pages();
  let activePage = page;
  let isNewTab = false;

  for (const p of pages) {
    if (p.url().includes('/settings')) {
      activePage = p;
      isNewTab = true;
      break;
    }
  }

  if (!activePage.url().includes('/settings')) {
    await activePage.goto('https://demo-docknow.onymos.net/settings');
    await activePage.waitForLoadState('domcontentloaded');
  }

  await activePage.waitForTimeout(1000);

  // Navigate to Customizations tab
  console.log('[ACTION] Clicking "Customizations" tab...');
  const customizationsTab = activePage.getByText('Customizations').first();
  await customizationsTab.waitFor({ state: 'visible', timeout: 15000 });
  await customizationsTab.click();
  await activePage.waitForTimeout(1000);

  // Click "+ PIN FOLDERS"
  console.log('[ACTION] Clicking "+ PIN FOLDERS" button...');
  const pinBtn = activePage.locator('button:has-text("PIN FOLDERS")').first();
  await pinBtn.waitFor({ state: 'visible', timeout: 10000 });
  await pinBtn.click({ force: true });
  await activePage.waitForTimeout(1000);

  // Modal selection
  console.log(`[ACTION] Locating and selecting "${CONFIG.folderName}" inside modal...`);
  const modal = activePage.locator('[role="dialog"]');
  await modal.waitFor({ state: 'visible', timeout: 10000 });

  const searchInput = modal.locator('input[type="search"], input[placeholder*="search" i], input[type="text"]').first();
  if (await searchInput.isVisible({ timeout: 2000 }).catch(() => false)) {
    await searchInput.fill(CONFIG.folderName);
    await activePage.waitForTimeout(600);
  }

  const folderItem = modal.locator(`:text("${CONFIG.folderName}"), :text("North Valley")`).first();
  const folderExists = await folderItem.isVisible({ timeout: 5000 }).catch(() => false);

  if (folderExists) {
    await folderItem.scrollIntoViewIfNeeded().catch(() => {});
    await folderItem.click({ force: true });
    await activePage.waitForTimeout(1000);

    console.log('[ACTION] Clicking "Select Folder" button...');
    const selectBtn = modal.locator('button:has-text("Select Folder")').first();
    if (await selectBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await selectBtn.click();
      await activePage.waitForTimeout(1500);
    }
  } else {
    console.log(`[INFO] "${CONFIG.folderName}" was already pinned. Closing modal...`);
    const closeBtn = modal.locator('button[aria-label="Close"], button:has-text("Cancel"), button:has-text("Close")').first();
    if (await closeBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await closeBtn.click().catch(() => {});
    } else {
      await activePage.keyboard.press('Escape').catch(() => {});
    }
  }

  // Return to Home
  console.log('[ACTION] Returning to Document Center...');
  if (isNewTab) {
    await activePage.close().catch(() => {});
    await page.bringToFront();
    await page.goto(CONFIG.url);
  } else {
    const docknowLogo = activePage.getByText(/Docknow/i).first();
    await docknowLogo.click().catch(() => {});
    await activePage.waitForTimeout(1500);
    await activePage.goto(CONFIG.url);
  }
  await page.waitForTimeout(2000);
  console.log(`[INFO] "${CONFIG.folderName}" successfully pinned and accessible on Home.`);
}

// ─── Open Folder Handler (from DocumentCenterPage.js) ─────────────────────────
async function openFolder(page) {
  logStep(`STEP 3 — Open "${CONFIG.folderName}" Folder`);

  console.log(`[ACTION] Locating and clicking folder: ${CONFIG.folderName}`);
  const folderLocator = page.getByText('North Valley').first();
  await folderLocator.waitFor({ state: 'visible', timeout: 20000 });
  await folderLocator.click();
  await page.waitForTimeout(2000);

  // Wait for patient files table to load
  await page.waitForSelector(':text("Needs Review"), :text("Maddie Johnson")', { timeout: 20000 }).catch(() => {});
  console.log('[ACTION] Folder contents loaded.');
}

// ─── Analyze Document Handler (from DocumentCenterPage.js) ─────────────────────
async function clickAnalyzePatient(page) {
  logStep(`STEP 4 — Click Analyze on "${CONFIG.patientName}"`);

  console.log(`[ACTION] Locating row for "${CONFIG.patientName}" (excluding Commonwell)...`);
  const docRow = page.locator('tr').filter({
    hasText: CONFIG.patientName,
    hasNotText: 'Commonwell',
  }).first();

  await docRow.waitFor({ state: 'visible', timeout: 20000 });
  await docRow.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);

  // Click the Analyze flare icon: data-testid="FlareOutlinedIcon"
  const flareButton = docRow.locator('button:has([data-testid="FlareOutlinedIcon"]), [data-testid="FlareOutlinedIcon"]').first();
  await flareButton.waitFor({ state: 'visible', timeout: 15000 });

  console.log(`[ACTION] Clicking Analyze Flare icon for "${CONFIG.patientName}"...`);
  await flareButton.click();
  await page.waitForTimeout(3000);
  console.log('[ACTION] Document view loaded.');
}

// ─── Digitize Form Handler (from DocumentViewPage.js) ─────────────────────────
async function clickDigitizeForm(page) {
  logStep('STEP 5 — Click "Digitize this Form"');

  const digitizeButton = page.getByText('Digitize this Form').first();
  await digitizeButton.waitFor({ state: 'visible', timeout: 90000 });
  console.log('[ACTION] Clicking "Digitize this Form"...');
  await digitizeButton.click();
  await page.waitForTimeout(3000);

  // Wait for the Digitized Form view to load
  await page.getByText('Digitized Form').first().waitFor({ state: 'visible', timeout: 30000 });
  console.log('[ACTION] Digitized Form view loaded successfully!');
}

// ─── Extract All Form Fields & Reference Data ─────────────────────────────────
async function extractFormAndReferenceData(page) {
  logStep('STEP 6 — Form Data & Reference Data Extraction (Magic Pen SKIPPED)');

  console.log('[INFO] Magic Pen (AutoFixNormalOutlinedIcon) is NOT clicked (as instructed).');
  await page.waitForTimeout(3000);

  console.log('[ACTION] Extracting all form fields with their unique IDs from the right panel...');

  const formData = await page.evaluate(() => {
    const fields = [];
    const seenIds = new Set();

    // Strategy 1: Find all named input, textarea, select, and combo-box fields
    const inputs = Array.from(document.querySelectorAll('input, textarea, select, [contenteditable="true"]'));

    inputs.forEach((el, index) => {
      if (el.type === 'hidden' || el.type === 'submit') return;

      // Determine clean, unique ID
      let id = el.id || el.getAttribute('data-field-id') || el.getAttribute('data-id') || el.name || `field_${index + 1}`;
      if (seenIds.has(id)) {
        id = `${id}_${index + 1}`;
      }
      seenIds.add(id);

      // Label extraction (check for attribute, parent label, or nearby heading)
      let label = '';
      if (el.id) {
        const labelEl = document.querySelector(`label[for="${el.id}"]`);
        if (labelEl) label = labelEl.innerText.trim();
      }
      if (!label) {
        const parentLabel = el.closest('label');
        if (parentLabel) label = parentLabel.innerText.replace(el.value || '', '').trim();
      }
      if (!label) {
        const container = el.closest('.react-aria-ComboBox, .MuiFormControl-root, [class*="form-group"], [class*="field"], div');
        const nearbyLabel = container?.querySelector('label, [class*="label"], [class*="title"], p, span');
        if (nearbyLabel && nearbyLabel !== el) {
          label = nearbyLabel.innerText.trim();
        }
      }
      if (!label) {
        label = el.getAttribute('aria-label') || el.placeholder || el.name || id;
      }

      fields.push({
        id: id,
        label: label.replace(/\s+/g, ' ').trim(),
        type: el.type || el.tagName.toLowerCase(),
        value: el.value || el.innerText?.trim() || '',
        selector: el.id ? `#${el.id}` : `[name="${el.name}"]` || `input:nth-of-type(${index + 1})`,
        placeholder: el.placeholder || '',
      });
    });

    return fields;
  });

  console.log('[ACTION] Extracting reference data from right-hand viewer...');

  const referenceData = await page.evaluate(() => {
    const refs = [];

    // Check specific reference row containers or supporting documentation blocks
    const refElements = document.querySelectorAll(
      '[id*="reference-row"], [aria-label*="references"], [class*="reference"], [class*="source"], [class*="supporting"], [class*="preview"], [class*="viewer"]'
    );

    refElements.forEach((el, idx) => {
      const text = el.innerText?.trim();
      if (text && text.length > 10 && text.length < 5000 && el.children.length < 20) {
        refs.push({
          id: el.id || el.getAttribute('data-id') || `reference_item_${idx + 1}`,
          tag: el.tagName.toLowerCase(),
          className: el.className,
          content: text.replace(/\s+/g, ' ').trim(),
        });
      }
    });

    return refs;
  });

  // Display Extracted Form Fields
  console.log('\n' + '-'.repeat(70));
  console.log(`EXTRACTED FORM DATA (${formData.length} fields found with IDs):`);
  console.log('-'.repeat(70));
  formData.forEach((f, i) => {
    console.log(`[${String(i + 1).padStart(2)}] ID       : "${f.id}"`);
    console.log(`     Label    : ${f.label || '(none)'}`);
    console.log(`     Type     : ${f.type}`);
    console.log(`     Value    : ${f.value ? `"${f.value}"` : '(empty)'}`);
    console.log(`     Selector : ${f.selector}`);
    console.log('     ' + '.'.repeat(60));
  });

  // Display Extracted Reference Data
  console.log('\n' + '-'.repeat(70));
  console.log(`EXTRACTED REFERENCE DATA (${referenceData.length} sections found):`);
  console.log('-'.repeat(70));
  referenceData.slice(0, 5).forEach((ref, i) => {
    console.log(`[${i + 1}] ID      : "${ref.id}"`);
    console.log(`    Content : ${ref.content.substring(0, 100)}...`);
  });

  // Save to JSON
  logStep('STEP 7 — Save Extracted Data to JSON Files');

  const formOutputFile = path.join(__dirname, 'form_data.json');
  const refOutputFile = path.join(__dirname, 'reference_data.json');

  fs.writeFileSync(formOutputFile, JSON.stringify({
    timestamp: new Date().toISOString(),
    patient: CONFIG.patientName,
    folder: CONFIG.folderName,
    totalFields: formData.length,
    fields: formData,
  }, null, 2), 'utf-8');

  fs.writeFileSync(refOutputFile, JSON.stringify({
    timestamp: new Date().toISOString(),
    patient: CONFIG.patientName,
    folder: CONFIG.folderName,
    totalSections: referenceData.length,
    referenceData: referenceData,
  }, null, 2), 'utf-8');

  console.log(`[OK] Saved form data fields      -> ${formOutputFile}`);
  console.log(`[OK] Saved reference panel data  -> ${refOutputFile}`);
}

// ─── MAIN EXECUTION ────────────────────────────────────────────────────────────
(async () => {
  console.log('============================================================');
  console.log('  DocKnow Playwright Automation — Microsoft Edge');
  console.log('============================================================');
  console.log(`  URL      : ${CONFIG.url}`);
  console.log(`  User     : ${CONFIG.email}`);
  console.log(`  Folder   : ${CONFIG.folderName}`);
  console.log(`  Patient  : ${CONFIG.patientName}`);
  console.log(`  Auth File: ${CONFIG.authFile}`);
  console.log('============================================================');

  const hasAuth = fs.existsSync(CONFIG.authFile);
  console.log(`[AUTH] Checking auth.json: ${hasAuth ? 'Found existing session' : 'Session not found, will authenticate'}`);

  const browser = await chromium.launch({
    channel: 'msedge',
    headless: CONFIG.headless,
    slowMo: CONFIG.slowMo,
    args: [
      '--disable-save-password-bubble',
      '--disable-autofill',
      '--disable-features=AutofillServerCommunication,AutofillShowTypePredictions,PasswordGeneration',
      '--no-default-browser-check',
      '--no-first-run',
      '--start-maximized',
    ],
  });

  const context = await browser.newContext({
    viewport: null,
    storageState: hasAuth ? CONFIG.authFile : undefined,
  });

  const page = await context.newPage();
  page.setDefaultTimeout(60000);

  try {
    // 1. Authenticate (uses auth.json or completes Microsoft login flow)
    await handleLogin(page, context);

    // 2. Ensure "North Valley Medical Center" is pinned
    await ensureFolderPinned(page);

    // 3. Open "North Valley Medical Center" folder in Document Center
    await openFolder(page);

    // 4. Locate Maddie Johnson and click Analyze (Flare icon)
    await clickAnalyzePatient(page);

    // 5. Click "Digitize this Form"
    await clickDigitizeForm(page);

    // 6. Extract Form Data (each field with unique ID) and Reference Data (Magic Pen SKIPPED)
    await extractFormAndReferenceData(page);

    console.log('\n' + '='.repeat(65));
    console.log('  AUTOMATION COMPLETED SUCCESSFULLY!');
    console.log('='.repeat(65));

    // Keep browser visible for 10 seconds for review
    await page.waitForTimeout(10000);

  } catch (err) {
    console.error('\n[ERROR] Automation encountered an error:', err.message);
    const screenshotPath = path.join(__dirname, 'error_screenshot.png');
    await page.screenshot({ path: screenshotPath, fullPage: true }).catch(() => {});
    console.error(`[ERROR] Screenshot captured at: ${screenshotPath}`);
  } finally {
    await browser.close();
    console.log('[BROWSER] Microsoft Edge closed.');
  }
})();
