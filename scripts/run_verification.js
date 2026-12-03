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
const readline = require('readline');
const { exec } = require('child_process');

const LoginPage = require('../pages/LoginPage');
const SettingsPage = require('../pages/SettingsPage');
const DocumentCenterPage = require('../pages/DocumentCenterPage');
const DocumentViewPage = require('../pages/DocumentViewPage');
const DigitizedFormPage = require('../pages/DigitizedFormPage');
const { generateHtmlReport } = require('./generateHtmlReport');

require('dotenv').config();

const dataDir = path.resolve(__dirname, '../data');
const reportDir = path.resolve(__dirname, '../report');
const txtReportDir = path.join(reportDir, 'txt');
const htmlReportDir = path.join(reportDir, 'html');
const authFile = path.resolve(__dirname, '../auth.json');

// Default automated pipeline: Maddie Johnson followed automatically by Casey Fossum
const DEFAULT_PIPELINE = [
  'maddie_johnson_reference.json',
  'casey_fossum_reference.json',
];

function getAvailablePatients() {
  const files = fs.readdirSync(dataDir)
    .filter(f => f.endsWith('_reference.json'))
    .sort((a, b) => {
      const ia = DEFAULT_PIPELINE.indexOf(a);
      const ib = DEFAULT_PIPELINE.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });

  return files.map(file => {
    const filePath = path.join(dataDir, file);
    let patientName = file.replace(/_reference\.json$/i, '').replace(/_/g, ' ');
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      if (parsed.patient) patientName = parsed.patient;
    } catch (_) {}
    return {
      fileName: file,
      filePath,
      patientName,
      reportPath: path.join(txtReportDir, file.replace(/(_reference)?\.json$/i, '_report.txt')),
      htmlReportPath: path.join(htmlReportDir, file.replace(/(_reference)?\.json$/i, '_report.html')),
    };
  });
}

function resolvePatientList(arg, availablePatients = getAvailablePatients()) {
  if (!arg || arg.trim().toLowerCase() === 'all') {
    return availablePatients;
  }

  const raw = arg.trim();
  const lower = raw.toLowerCase();
  const normalized = lower.replace(/\s+/g, '_');

  // Match by option number if passed
  const num = Number(raw);
  if (Number.isInteger(num) && num >= 1 && num <= availablePatients.length) {
    return [availablePatients[num - 1]];
  }
  if (Number.isInteger(num) && num === availablePatients.length + 1) {
    return availablePatients;
  }

  // Exact filename or partial patient/filename match
  const matched = availablePatients.find(p =>
    p.fileName.toLowerCase() === lower ||
    p.fileName.toLowerCase() === `${normalized}_reference.json` ||
    p.patientName.toLowerCase() === lower ||
    p.patientName.toLowerCase().includes(lower) ||
    p.fileName.toLowerCase().includes(normalized)
  );

  if (!matched) {
    throw new Error(`Patient/reference not found for "${raw}". Available: ${availablePatients.map(p => p.patientName).join(', ')}`);
  }

  return [matched];
}

function openHtmlInBrowser(filePath) {
  if (!filePath || !fs.existsSync(filePath) || process.env.NO_OPEN_REPORT === 'true') return;
  const cmd = process.platform === 'win32'
    ? `start "" "${filePath}"`
    : process.platform === 'darwin'
      ? `open "${filePath}"`
      : `xdg-open "${filePath}"`;
  exec(cmd, () => {});
}

function isLikelySiteDown(errMsg, bodyText) {
  const msg = String(errMsg || '').toLowerCase();
  const networkDown = /err_name_not_resolved|err_connection_refused|err_connection_timed_out|err_connection_reset|err_internet_disconnected|err_ssl|econnrefused|enotfound|etimedout|net::err_|502 bad gateway|503 service|504 gateway/.test(msg);
  const blankLoadTimeout = /timeout.*exceeded/i.test(msg) && String(bodyText || '').trim().length === 0;
  return networkDown || blankLoadTimeout;
}

function promptPatientSelection(availablePatients) {
  return new Promise((resolve) => {
    console.log('\n============================================================');
    console.log('  Select Patient to Run (Pre + Post Analysis)');
    console.log('============================================================');
    availablePatients.forEach((p, idx) => {
      console.log(`  ${idx + 1}. ${p.patientName} (${p.fileName})`);
    });
    console.log(`  ${availablePatients.length + 1}. All Patients`);
    console.log('============================================================');

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    rl.question('\nEnter option number or patient name (e.g. 1, maddie, casey): ', (answer) => {
      rl.close();
      const input = answer.trim();
      if (!input) {
        console.error('[ERROR] No patient selected. Exiting.');
        process.exit(1);
      }
      resolve(input);
    });
  });
}

async function verifyPatient(page, patientConfig, isFirstPatient) {
  const { fileName, filePath, reportPath, htmlReportPath } = patientConfig;
  const ref = JSON.parse(fs.readFileSync(filePath, 'utf-8'));

  const terminalLines = [];
  const originalConsoleLog = console.log;
  console.log = (...args) => {
    const line = args.map(a => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    terminalLines.push(line);
    originalConsoleLog(...args);
  };

  try {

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
    const magicPenClicked = await digitizedFormPage.clickMagicPen();
    if (magicPenClicked) {
      postResults = await digitizedFormPage.validatePostAnalysisFields(postFieldsToVerify);
    } else {
      console.log('[POST-ANALYSIS SKIPPED] Magic Pen is not available for this patient.');
    }
  } else {
    console.log('\n[POST-ANALYSIS SKIPPED] Reference data contains Pre-Analysis only.');
  }

  // Step 8: Save terminal-style report into report/ folder
  const passedPre = preResults.filter(r => r.pass).length;
  const failedPre = preResults.filter(r => !r.pass);
  const totalPost = postResults.fieldResults.length;
  const passedPost = postResults.fieldResults.filter(r => r.pass).length;
  const failedPost = postResults.fieldResults.filter(r => !r.pass);

  const targetHtmlReportPath = htmlReportPath || path.join(htmlReportDir, path.basename(reportPath).replace(/\.txt$/i, '.html'));

  console.log('\n' + '='.repeat(65));
  console.log(`  PATIENT SUMMARY: ${ref.patient.toUpperCase()}`);
  console.log('='.repeat(65));
  console.log(`  Pre-Analysis  -> Checked: ${preResults.length} | Passed: ${passedPre} | Failed: ${failedPre.length}`);
  console.log(`  Post-Analysis -> Checked: ${totalPost} | Passed: ${passedPost} | Failed: ${failedPost.length}`);
  console.log(`  Text Report   -> ${reportPath}`);
  console.log(`  HTML Report   -> ${targetHtmlReportPath}`);
  console.log('='.repeat(65) + '\n');

  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.mkdirSync(path.dirname(targetHtmlReportPath), { recursive: true });
  fs.writeFileSync(reportPath, terminalLines.join('\n') + '\n', 'utf-8');
  generateHtmlReport(
    {
      patient: ref.patient,
      document: ref.document,
      folder: ref.folder,
      sectionResults,
      preResults,
      postResults,
      terminalLines,
    },
    targetHtmlReportPath
  );

  return {
    patient: ref.patient,
    preTotal: preResults.length,
    prePassed: passedPre,
    preFailed: failedPre.length,
    postTotal: totalPost,
    postPassed: passedPost,
    postFailed: failedPost.length,
    reportFile: targetHtmlReportPath,
  };
  } finally {
    console.log = originalConsoleLog;
  }
}

(async () => {
  const availablePatients = getAvailablePatients();
  const patientArg = process.argv.slice(2).find(arg => !arg.startsWith('--'));
  const selectedInput = patientArg || process.env.PATIENT_REF || await promptPatientSelection(availablePatients);
  const patientPipeline = resolvePatientList(selectedInput, availablePatients);

  console.log('============================================================');
  console.log('  DocKnow Automation — Multi-Patient Sequential Execution');
  console.log(`  Pipeline Queue: ${patientPipeline.map(p => p.fileName).join(' -> ')}`);
  console.log('============================================================\n');

  const hasAuth = fs.existsSync(authFile);
  console.log(`[AUTH] Checking auth.json session: ${hasAuth ? 'Active session available' : 'Will authenticate'}`);

  const launchArgs = [
    '--disable-save-password-bubble',
    '--disable-autofill',
    '--no-default-browser-check',
    '--no-first-run',
    '--start-maximized',
  ];
  const isHeadless = process.env.HEADED === 'false' ? true : false;
  const slowMoVal = Number(process.env.SLOW_MO) || 300;
  let browser;
  try {
    browser = await chromium.launch({
      channel: 'msedge',
      headless: isHeadless,
      slowMo: slowMoVal,
      args: launchArgs,
    });
  } catch (_) {
    browser = await chromium.launch({
      headless: isHeadless,
      slowMo: slowMoVal,
      args: launchArgs,
    });
  }

  const context = await browser.newContext({
    viewport: null,
    storageState: hasAuth ? authFile : undefined,
  });

  const page = await context.newPage();
  page.setDefaultTimeout(60000);

  const pipelineResults = [];
  let activePatientConfig = patientPipeline[0];
  let lastHtmlReportPath = null;

  try {
    for (let i = 0; i < patientPipeline.length; i++) {
      const patientConfig = patientPipeline[i];
      activePatientConfig = patientConfig;
      const isFirst = i === 0;

      const result = await verifyPatient(page, patientConfig, isFirst);
      pipelineResults.push(result);
      lastHtmlReportPath = result.reportFile;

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
    const bodyText = await page.evaluate(() => document.body ? document.body.innerText : '').catch(() => '');
    const currentUrl = page.url();
    const siteDown = isLikelySiteDown(err.message, bodyText);

    const errorLines = [];
    if (siteDown) {
      errorLines.push('=================================================================');
      errorLines.push('  [SITE DOWN] DocKnow site is down or not responding!');
      errorLines.push(`  Patient : ${activePatientConfig.patientName}`);
      errorLines.push(`  URL     : ${currentUrl || 'https://demo-docknow.onymos.net/'}`);
      errorLines.push(`  Reason  : ${err.message}`);
      errorLines.push('=================================================================');
    } else {
      errorLines.push('=================================================================');
      errorLines.push('  [ERROR] Automation pipeline failed!');
      errorLines.push(`  Patient : ${activePatientConfig.patientName}`);
      errorLines.push(`  URL     : ${currentUrl}`);
      errorLines.push(`  Reason  : ${err.message}`);
      errorLines.push('=================================================================');
    }

    console.error('\n' + errorLines.join('\n') + '\n');

    const errScreenshot = path.resolve(__dirname, `../screenshots/${Date.now()}_pipeline_error.png`);
    fs.mkdirSync(path.dirname(errScreenshot), { recursive: true });
    await page.screenshot({ path: errScreenshot, fullPage: true }).catch(() => {});
    console.error(`[ERROR] Screenshot saved to: ${errScreenshot}`);
    errorLines.push(`[ERROR] Screenshot saved to: ${errScreenshot}`);

    // Write TXT + HTML error report so user sees the friendly reason in browser
    try {
      const ref = activePatientConfig.filePath
        ? JSON.parse(fs.readFileSync(activePatientConfig.filePath, 'utf-8'))
        : { patient: activePatientConfig.patientName, document: activePatientConfig.patientName, folder: activePatientConfig.folderName || '' };
      fs.mkdirSync(path.dirname(activePatientConfig.reportPath), { recursive: true });
      fs.mkdirSync(path.dirname(activePatientConfig.htmlReportPath), { recursive: true });
      fs.writeFileSync(activePatientConfig.reportPath, errorLines.join('\n') + '\n', 'utf-8');
      generateHtmlReport(
        {
          patient: ref.patient,
          document: ref.document,
          folder: ref.folder,
          sectionResults: [],
          preResults: [],
          postResults: { totalSupportingDocs: 0, fieldResults: [] },
          terminalLines: errorLines,
        },
        activePatientConfig.htmlReportPath
      );
      lastHtmlReportPath = activePatientConfig.htmlReportPath;
      console.log(`[REPORT] Error HTML report saved to: ${lastHtmlReportPath}`);
    } catch (_) {}

    process.exitCode = 1;
  } finally {
    await browser.close();
    console.log('[BROWSER] Browser closed cleanly.');
    if (lastHtmlReportPath) {
      console.log(`[REPORT] Opening HTML report in browser: ${lastHtmlReportPath}`);
      openHtmlInBrowser(lastHtmlReportPath);
    }
  }
})();
