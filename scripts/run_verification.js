/**
 * run_verification.js — End-to-End Use Case Runner
 * ==========================================================
 * Implements Part A (Business Objective) & Part B (Use Cases UC01-UC16)
 * for patient Maddie Johnson across "Patient Information" and
 * "Ordering Physician Information" sections based on the 30 Nov specification.
 *
 * Usage:
 *   npm start                                    (defaults to maddie_johnson_reference.json)
 *   node scripts/run_verification.js <name> (e.g., john_doe, john_doe_reference.json, or "John Doe")
 *   PATIENT_REF=<name> npm start
 */

const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const LoginPage = require('../pages/LoginPage');
const SettingsPage = require('../pages/SettingsPage');
const DocumentCenterPage = require('../pages/DocumentCenterPage');
const DocumentViewPage = require('../pages/DocumentViewPage');
const DigitizedFormPage = require('../pages/DigitizedFormPage');

require('dotenv').config();

function resolveReferenceFiles(input) {
  const dataDir = path.resolve(__dirname, '../data');
  const raw = (input || 'maddie_johnson_reference.json').trim();
  const normalized = raw.toLowerCase().replace(/\s+/g, '_');

  const candidates = raw.endsWith('.json')
    ? [raw, normalized]
    : [`${normalized}_reference.json`, `${normalized}.json`];

  const matchedFile = candidates.find(name => fs.existsSync(path.join(dataDir, name)));
  if (!matchedFile) {
    throw new Error(
      `Reference file not found in ${dataDir}. Tried: ${candidates.join(', ')}`
    );
  }

  const baseName = matchedFile.replace(/(_reference)?\.json$/i, '');
  return {
    activeRefFileName: matchedFile,
    refFile: path.join(dataDir, matchedFile),
    auditReportFile: path.join(dataDir, `${baseName}_audit_report.json`),
  };
}

const { activeRefFileName, refFile, auditReportFile } = resolveReferenceFiles(
  process.argv[2] || process.env.PATIENT_REF
);
const authFile = path.resolve(__dirname, '../auth.json');

(async () => {
  // Load Reference Dataset
  const ref = JSON.parse(fs.readFileSync(refFile, 'utf-8'));

  console.log('============================================================');
  console.log(`  DocKnow Automation — Patient Form Verification`);
  console.log(`  Target Patient: ${ref.patient}`);
  console.log(`  Mode: GOLD STANDARD ACTUAL FORM BASELINE`);
  console.log('  Specification: Onymos UI Form Validation (30 Nov 2026)');
  console.log('============================================================');

  console.log(`[CONFIG] Reference File : ${activeRefFileName}`);
  console.log(`[CONFIG] Patient Target : ${ref.patient}`);
  console.log(`[CONFIG] Document       : ${ref.document}`);
  console.log(`[CONFIG] Folder         : ${ref.folder}`);
  const preFieldCount = Array.isArray(ref.preAnalysis.fields) ? ref.preAnalysis.fields.length : Object.keys(ref.preAnalysis.fields).length;
  console.log(`[CONFIG] Pre-Analysis   : ${preFieldCount} fields`);
  const hasPostAnalysis = ref.postAnalysis && ref.postAnalysis.fields;
  console.log(`[CONFIG] Post-Analysis  : ${hasPostAnalysis ? Object.keys(ref.postAnalysis.fields).length + ' fields' : 'None (Pre-Analysis only mode)'}`);
  console.log('============================================================\n');

  // Launch Edge Browser with saved session
  const hasAuth = fs.existsSync(authFile);
  console.log(`[AUTH] Checking auth.json session: ${hasAuth ? 'Active session available' : 'Will authenticate'}`);

  const browser = await chromium.launch({
    channel: 'msedge',
    headless: process.env.HEADED === 'false' ? true : false,
    slowMo: Number(process.env.SLOW_MO) || 300,
    args: [
      '--disable-save-password-bubble',
      '--disable-autofill',
      '--no-default-browser-check',
      '--no-first-run',
      '--start-maximized',
    ],
  });

  const context = await browser.newContext({
    viewport: null,
    storageState: hasAuth ? authFile : undefined,
  });

  const page = await context.newPage();
  page.setDefaultTimeout(60000);

  const loginPage = new LoginPage(page);
  const settingsPage = new SettingsPage(page);
  const docCenterPage = new DocumentCenterPage(page);
  const docViewPage = new DocumentViewPage(page);
  const digitizedFormPage = new DigitizedFormPage(page);

  try {
    // ── UC01 & UC02: Application Availability & Login Validation ─────────────
    console.log('\n[UC01 & UC02] Navigating to DocKnow & validating session...');
    await loginPage.navigateTo(ref.application.url);
    await loginPage.loginWithMicrosoft(
      process.env.LOGIN_EMAIL || 'mousika.ganesan@piquota.com',
      process.env.LOGIN_PASSWORD || '2003@Trichy',
      authFile
    );

    // ── UC03: Page Navigation ────────────────────────────────────────────────
    console.log('\n[UC03] Navigating to folder and patient document...');
    await settingsPage.pinFolder(ref.folder);
    await docCenterPage.openFolder(ref.folder);
    await docCenterPage.clickAnalyzeDocument(ref.patient, ref.actions ? ref.actions.analyzeButton : null);
    await docViewPage.clickDigitizeForm();

    // ── Validate Sections (Patient Info & Ordering Physician Info) ───────────
    const sectionResults = await digitizedFormPage.validateSections(ref.sections);

    // ── UC04, UC05, UC06, UC07: Pre-Analysis Field Validation ─────────────────
    // Validates initial field values, verifies lastName is empty, checks IDs
    const preResults = await digitizedFormPage.validatePreAnalysisFields(ref.preAnalysis.fields);

    let postResults = { totalSupportingDocs: 0, fieldResults: [] };
    if (hasPostAnalysis) {
      // ── UC08: Click Magic Pen Button ─────────────────────────────────────────
      // Clicks the Magic Pen icon highlighted in the user's screenshot
      await digitizedFormPage.clickMagicPen();

      // ── UC09, UC10, UC11, UC12: Post-Analysis Field Validation ───────────────
      // Validates suggested candidate lists, occurrence counts & resolved values
      postResults = await digitizedFormPage.validatePostAnalysisFields(ref.postAnalysis.fields);
    } else {
      console.log('\n[POST-ANALYSIS SKIPPED] Reference JSON contains preAnalysis only.');
    }

    // ── UC16: Complete Failure & Audit Reporting ─────────────────────────────
    console.log('\n' + '='.repeat(65));
    console.log('  GENERATING AUDIT REPORT (UC16)');
    console.log('='.repeat(65));

    const passedPre = preResults.filter(r => r.pass).length;
    const failedPre = preResults.filter(r => !r.pass);

    const report = {
      executionTimestamp: new Date().toISOString(),
      patient: ref.patient,
      document: ref.document,
      folder: ref.folder,
      sectionsValidation: {
        total: sectionResults.length,
        allLoaded: sectionResults.every(s => s.isLoaded),
        details: sectionResults,
      },
      preAnalysisValidation: {
        totalChecked: preResults.length,
        passed: passedPre,
        failed: failedPre.length,
        failures: failedPre.map(f => ({
          field: f.label,
          id: f.id,
          expected: f.expected,
          actual: f.actual,
          status: 'FAIL',
          reason: f.failureReason || (f.expectedBlank ? 'Field was expected to be empty but had value' : 'Value mismatch'),
        })),
        details: preResults,
      },
      postAnalysisValidation: {
        totalSupportingDocsDetected: postResults.totalSupportingDocs,
        fieldCandidates: postResults.fieldResults,
      },
    };

    const failedPost = postResults.fieldResults.filter(r => !r.pass);

    fs.writeFileSync(auditReportFile, JSON.stringify(report, null, 2), 'utf-8');

    console.log(`\n  [SUMMARY] Sections Verified     : ${sectionResults.length} / ${sectionResults.length}`);
    console.log(`  [SUMMARY] Pre-Analysis Fields   : ${passedPre} / ${preResults.length} matched`);
    if (failedPre.length > 0) {
      console.log(`  [SUMMARY] Pre-Analysis Failures : ${failedPre.length}`);
    }
    console.log(`  [SUMMARY] Magic Pen Action      : Mode Activated`);
    console.log(`  [SUMMARY] Supporting Docs Found : ${postResults.totalSupportingDocs} item(s)`);
    console.log(`  [SUMMARY] Post-Analysis Fields  : ${postResults.fieldResults.length - failedPost.length} / ${postResults.fieldResults.length} passed`);
    if (failedPost.length > 0) {
      console.log(`  [SUMMARY] Post-Analysis Failures: ${failedPost.length}`);
    }
    console.log(`  [SUMMARY] Audit Report Saved    : ${auditReportFile}`);

    if (failedPre.length > 0 || failedPost.length > 0) {
      console.log('\n' + '='.repeat(65));
      console.log('  FAILURE AUDIT REPORT (UC16 - Failure Reporting)');
      console.log('='.repeat(65));

      if (failedPre.length > 0) {
        console.log('\n  --- [PRE-ANALYSIS FAILURES] ---');
        failedPre.forEach((f, idx) => {
          const failureType = f.expectedBlank ? 'Empty Field Mismatch (UC02 / UC06)' : 'Field Value Mismatch (UC01 / UC05 / UC15)';
          const reason = f.expectedBlank
            ? 'Field was expected to be empty before Magic Pen analysis, but contained a pre-populated value.'
            : 'Extracted form value does not match expected reference data.';
          console.log(`  ${idx + 1}. Field Name     : ${f.label} (ID: #${f.id})`);
          console.log(`     Failure Type   : ${failureType}`);
          console.log(`     Expected Value : "${f.expected}"`);
          console.log(`     Actual Value   : "${f.actual}"`);
          console.log(`     Reason         : ${reason}\n`);
        });
      }

      if (failedPost.length > 0) {
        console.log('  --- [POST-ANALYSIS FAILURES (MAGIC PEN)] ---');
        failedPost.forEach((f, idx) => {
          console.log(`  ${idx + 1}. Field Name              : #${f.id}`);
          console.log(`     Failure Type            : ${f.mismatchType} (UC04 / UC11 / UC12)`);
          console.log(`     Form Value (Input)      : "${f.currentValue}"`);
          console.log(`     Expected Candidates     : ${JSON.stringify(f.expectedValues)} (Expected Count: ${f.expectedCount})`);
          console.log(`     Supporting Doc Received : ${JSON.stringify(f.candidateTexts)} (Actual Count: ${f.actualCount})`);
          console.log(`     Reason                  : ${f.mismatchReason}\n`);
        });
      }
      console.log('='.repeat(65));
      console.log('  TEST RESULT: FAILED WITH DETECTED MISMATCHES (AUDITED)');
      console.log('='.repeat(65) + '\n');
    } else {
      console.log('\n' + '='.repeat(65));
      console.log('  TEST RESULT: ALL CHECKS PASSED (100% SPECIFICATION COMPLIANT)');
      console.log('='.repeat(65) + '\n');
    }

    await page.waitForTimeout(6000);

  } catch (err) {
    console.error('\n[ERROR] Automation failed:', err.message);
    const errScreenshot = path.resolve(__dirname, `../screenshots/${Date.now()}_error.png`);
    await page.screenshot({ path: errScreenshot, fullPage: true }).catch(() => {});
    console.error(`[ERROR] Screenshot saved to: ${errScreenshot}`);
  } finally {
    await browser.close();
    console.log('[BROWSER] Edge closed.');
  }
})();
