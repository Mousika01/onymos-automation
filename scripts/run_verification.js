/**
 * run_verification.js — Automated Patient Verification Pipeline
 * ==============================================================
 * Automates form validation across multiple patients sequentially:
 *   1. Maddie Johnson (maddie_johnson_reference.json)
 *   2. Casey Fossum   (casey_fossum_reference.json)
 *
 * Usage:
 *   npm start                                  -> Runs Maddie Johnson, then automatically runs Casey Fossum
 *   node scripts/run_verification.js maddie    -> Runs Maddie Johnson only
 *   node scripts/run_verification.js casey     -> Runs Casey Fossum only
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

const dataDir = path.resolve(__dirname, '../data');
const authFile = path.resolve(__dirname, '../auth.json');

// Default automated pipeline: Maddie Johnson followed automatically by Casey Fossum
const DEFAULT_PIPELINE = [
  'maddie_johnson_reference.json',
  'casey_fossum_reference.json',
];

function resolvePatientList(arg) {
  if (!arg || arg.trim().toLowerCase() === 'all') {
    return DEFAULT_PIPELINE.map(file => ({
      fileName: file,
      filePath: path.join(dataDir, file),
      reportPath: path.join(dataDir, file.replace(/(_reference)?\.json$/i, '_audit_report.json')),
    }));
  }

  const raw = arg.trim();
  const normalized = raw.toLowerCase().replace(/\s+/g, '_');
  const candidates = raw.endsWith('.json')
    ? [raw, normalized]
    : [`${normalized}_reference.json`, `${normalized}.json`];

  const matched = candidates.find(name => fs.existsSync(path.join(dataDir, name)));
  if (!matched) {
    throw new Error(`Reference file not found in ${dataDir}. Tried: ${candidates.join(', ')}`);
  }

  return [{
    fileName: matched,
    filePath: path.join(dataDir, matched),
    reportPath: path.join(dataDir, matched.replace(/(_reference)?\.json$/i, '_audit_report.json')),
  }];
}

async function verifyPatient(page, patientConfig, isFirstPatient) {
  const { fileName, filePath, reportPath } = patientConfig;
  const ref = JSON.parse(fs.readFileSync(filePath, 'utf-8'));

  const loginPage = new LoginPage(page);
  const settingsPage = new SettingsPage(page);
  const docCenterPage = new DocumentCenterPage(page);
  const docViewPage = new DocumentViewPage(page);
  const digitizedFormPage = new DigitizedFormPage(page);

  const allFields = Array.isArray(ref.preAnalysis.fields)
    ? ref.preAnalysis.fields
    : Object.values(ref.preAnalysis.fields);
  const activeFields = allFields.filter(f => !f.skip && !f.disabled);
  const skippedCount = allFields.length - activeFields.length;
  const preFieldCount = activeFields.length;

  // Extract post-analysis fields either from embedded field.postAnalysis (Option A) or ref.postAnalysis.fields
  const embeddedPostFields = activeFields.filter(f => f.postAnalysis);
  const externalPostFields = (ref.postAnalysis && ref.postAnalysis.fields)
    ? (Array.isArray(ref.postAnalysis.fields) ? ref.postAnalysis.fields : Object.values(ref.postAnalysis.fields))
    : [];
  const postFieldsToVerify = embeddedPostFields.length > 0 ? embeddedPostFields : externalPostFields;
  const hasPostAnalysis = postFieldsToVerify.length > 0;

  console.log('\n' + '#'.repeat(70));
  console.log(`  STARTING PATIENT VERIFICATION: ${ref.patient.toUpperCase()}`);
  console.log('#'.repeat(70));
  console.log(`[CONFIG] Reference File : ${fileName}`);
  console.log(`[CONFIG] Patient Target : ${ref.patient}`);
  console.log(`[CONFIG] Document       : ${ref.document || ref.patient}`);
  console.log(`[CONFIG] Folder         : ${ref.folder || 'North Valley Medical Center'}`);
  console.log(`[CONFIG] Pre-Analysis   : ${preFieldCount} active fields (${skippedCount} temporarily commented out)`);
  console.log(`[CONFIG] Post-Analysis  : ${hasPostAnalysis ? postFieldsToVerify.length + ' fields' : 'None (Pre-Analysis only mode)'}`);
  console.log('='.repeat(70) + '\n');

  // Step 1: Navigate to application and ensure session is active
  if (isFirstPatient) {
    console.log('[STEP 1] Navigating to portal & validating login session...');
    await loginPage.navigateTo(ref.application.url);
    await loginPage.loginWithMicrosoft(
      process.env.LOGIN_EMAIL || 'mousika.ganesan@piquota.com',
      process.env.LOGIN_PASSWORD || '2003@Trichy',
      authFile
    );
  } else {
    console.log('[STEP 1] Returning to Document Center for next patient...');
    await loginPage.navigateTo(ref.application.url);
    await page.waitForTimeout(3000);
  }

  // Step 2: Open folder & locate patient document
  console.log('\n[STEP 2] Locating folder and patient document...');
  const folderName = ref.folder || 'North Valley Medical Center';
  await settingsPage.pinFolder(folderName);
  await docCenterPage.openFolder(folderName);

  // Step 3: Click Analyze on target patient row
  console.log(`\n[STEP 3] Opening document for "${ref.patient}"...`);
  await docCenterPage.clickAnalyzeDocument(
    ref.patient,
    ref.actions ? ref.actions.analyzeButton : null
  );

  // Step 4: Click "Digitize this Form"
  console.log('\n[STEP 4] Clicking "Digitize this Form"...');
  await docViewPage.clickDigitizeForm();

  // Step 5: Validate Sections if configured in reference JSON
  let sectionResults = [];
  if (ref.sections && ref.sections.length > 0) {
    console.log('\n[STEP 5] Validating form sections...');
    sectionResults = await digitizedFormPage.validateSections(ref.sections);
  }

  const isPostOnly = process.argv.includes('--post-only') || process.env.POST_ONLY === 'true';

  // Step 6: Validate Pre-Analysis Fields
  let preResults = [];
  if (!isPostOnly) {
    console.log('\n[STEP 6] Validating Pre-Analysis Form Fields...');
    preResults = await digitizedFormPage.validatePreAnalysisFields(ref.preAnalysis.fields);
  } else {
    console.log('\n[PRE-ANALYSIS SKIPPED] Running in Post-Analysis Only Mode (--post-only).');
  }

  // Step 7: Post-Analysis (if present)
  let postResults = { totalSupportingDocs: 0, fieldResults: [] };
  if (hasPostAnalysis) {
    console.log('\n[STEP 7] Executing Magic Pen & Post-Analysis validation...');
    await digitizedFormPage.clickMagicPen();
    postResults = await digitizedFormPage.validatePostAnalysisFields(postFieldsToVerify);
  } else {
    console.log('\n[POST-ANALYSIS SKIPPED] Reference data contains Pre-Analysis only.');
  }

  // Step 8: Generate Audit Report
  const passedPre = preResults.filter(r => r.pass).length;
  const failedPre = preResults.filter(r => !r.pass);
  const failedPost = postResults.fieldResults.filter(r => !r.pass);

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

  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf-8');

  console.log('\n' + '='.repeat(65));
  console.log(`  PATIENT SUMMARY: ${ref.patient.toUpperCase()}`);
  console.log('='.repeat(65));
  console.log(`  Pre-Analysis Fields Checked : ${preResults.length}`);
  console.log(`  Passed                      : ${passedPre}`);
  console.log(`  Failed                      : ${failedPre.length}`);
  console.log(`  Audit Report Saved          : ${reportPath}`);
  console.log('='.repeat(65) + '\n');

  return {
    patient: ref.patient,
    totalFields: preResults.length,
    passed: passedPre,
    failed: failedPre.length,
    auditReport: reportPath,
  };
}

(async () => {
  const patientArg = process.argv.slice(2).find(arg => !arg.startsWith('--'));
  const patientPipeline = resolvePatientList(patientArg || process.env.PATIENT_REF);

  console.log('============================================================');
  console.log('  DocKnow Automation — Multi-Patient Sequential Execution');
  console.log(`  Pipeline Queue: ${patientPipeline.map(p => p.fileName).join(' -> ')}`);
  console.log('============================================================\n');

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

  const pipelineResults = [];

  try {
    for (let i = 0; i < patientPipeline.length; i++) {
      const patientConfig = patientPipeline[i];
      const isFirst = i === 0;

      const result = await verifyPatient(page, patientConfig, isFirst);
      pipelineResults.push(result);

      if (i < patientPipeline.length - 1) {
        console.log(`\n>>> Patient "${result.patient}" completed. Transitioning to next patient in 3 seconds...\n`);
        await page.waitForTimeout(3000);
      }
    }

    // Final Overall Summary
    console.log('\n' + '='.repeat(70));
    console.log('  AUTOMATION PIPELINE COMPLETED — ALL PATIENTS PROCESSED');
    console.log('='.repeat(70));
    console.table(pipelineResults);
    console.log('='.repeat(70) + '\n');

    await page.waitForTimeout(3000);

  } catch (err) {
    console.error('\n[ERROR] Automation pipeline error:', err.message);
    const errScreenshot = path.resolve(__dirname, `../screenshots/${Date.now()}_pipeline_error.png`);
    await page.screenshot({ path: errScreenshot, fullPage: true }).catch(() => {});
    console.error(`[ERROR] Screenshot saved to: ${errScreenshot}`);
  } finally {
    await browser.close();
    console.log('[BROWSER] Browser closed cleanly.');
  }
})();
