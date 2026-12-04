/**
 * run_verification.js — Automated Patient Verification Pipeline
 * ==============================================================
 * Usage:
 *   npm start                                  -> Interactive mode selection
 *   npm run live                               -> Live Folder & Patient Explorer
 *   node scripts/run_verification.js maddie    -> Runs Maddie Johnson only
 *   node scripts/run_verification.js casey     -> Runs Casey Fossum only
 */

const path = require('path');
const fs = require('fs');

const LoginPage = require('../pages/LoginPage');
const SettingsPage = require('../pages/SettingsPage');
const DocumentCenterPage = require('../pages/DocumentCenterPage');
const DocumentViewPage = require('../pages/DocumentViewPage');
const DigitizedFormPage = require('../pages/DigitizedFormPage');

const { launchBrowser, createContextAndPage, openHtmlInBrowser } = require('../utils/browserHelper');
const { DEFAULT_SECTIONS, slugifyName, getAvailablePatients, resolvePatientList, findMatchingReference, saveDraftReference } = require('../utils/referenceHelper');
const { savePatientReports, buildSummaryRow, printPatientSummary, isLikelySiteDown, formatFriendlyError } = require('../utils/reportHelper');
const { askTerminal, promptPatientSelection, promptLiveSelection, promptAnalysisMode } = require('../utils/promptHelper');

require('dotenv').config();

const dataDir = path.resolve(__dirname, '../data');
const reportDir = path.resolve(__dirname, '../report');
const txtReportDir = path.join(reportDir, 'txt');
const htmlReportDir = path.join(reportDir, 'html');
const authFile = path.resolve(__dirname, '../auth.json');

const APP_URL = 'https://demo-docknow.onymos.net/';

function captureConsole(fn) {
  const terminalLines = [];
  const originalConsoleLog = console.log;
  console.log = (...args) => {
    const line = args.map(a => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    terminalLines.push(line);
    originalConsoleLog(...args);
  };
  return {
    terminalLines,
    restore: () => { console.log = originalConsoleLog; },
    run: async () => {
      try {
        return await fn(terminalLines);
      } finally {
        console.log = originalConsoleLog;
      }
    },
  };
}

async function openFolderPath(docCenterPage, folderName, subfolder) {
  await docCenterPage.openFolder(folderName);
  if (subfolder) {
    const subParts = String(subfolder).split(/\s*[>/]\s*/).filter(Boolean);
    for (const sub of subParts) {
      await docCenterPage.openSubfolder(sub);
    }
  }
}

async function resolveAnalysisMode(digitizedFormPage, patientName, isPostOnly, allowPost = true, promptUser = true) {
  if (isPostOnly) {
    return { runPre: false, runPost: allowPost };
  }
  if (!allowPost) {
    return { runPre: true, runPost: false };
  }
  const magicPenAvailable = await digitizedFormPage.hasMagicPen();
  if (!magicPenAvailable) {
    console.log('\n[MODE] Magic Pen is not available on this form — running Pre-Analysis only.');
    return { runPre: true, runPost: false };
  }
  if (!promptUser) {
    return { runPre: true, runPost: true };
  }
  const mode = await promptAnalysisMode(patientName);
  return {
    runPre: mode === 'pre' || mode === 'both',
    runPost: mode === 'post' || mode === 'both',
  };
}

async function verifyPatient(page, patientConfig, isFirstPatient, promptUser = false) {
  const { fileName, filePath, reportPath, htmlReportPath } = patientConfig;
  const ref = JSON.parse(fs.readFileSync(filePath, 'utf-8'));

  const logger = captureConsole(async (terminalLines) => {
    const loginPage = new LoginPage(page);
    const settingsPage = new SettingsPage(page);
    const docCenterPage = new DocumentCenterPage(page);
    const docViewPage = new DocumentViewPage(page);
    const digitizedFormPage = new DigitizedFormPage(page);

    const allFields = Array.isArray(ref.preAnalysis.fields) ? ref.preAnalysis.fields : Object.values(ref.preAnalysis.fields);
    const activeFields = allFields.filter(f => !f.skip && !f.disabled);
    const embeddedPostFields = activeFields.filter(f => f.postAnalysis);
    const externalPostFields = (ref.postAnalysis && ref.postAnalysis.fields)
      ? (Array.isArray(ref.postAnalysis.fields) ? ref.postAnalysis.fields : Object.values(ref.postAnalysis.fields))
      : [];
    const postFieldsToVerify = embeddedPostFields.length > 0 ? embeddedPostFields : externalPostFields;
    const isPostOnly = process.argv.includes('--post-only') || process.env.POST_ONLY === 'true';

    console.log('\n' + '#'.repeat(70));
    console.log(`  STARTING PATIENT VERIFICATION: ${ref.patient.toUpperCase()}`);
    console.log('#'.repeat(70));
    console.log(`[CONFIG] Reference File : ${fileName}`);
    console.log(`[CONFIG] Patient Target : ${ref.patient}`);
    console.log(`[CONFIG] Document       : ${ref.document || ref.patient}`);
    console.log(`[CONFIG] Folder         : ${ref.folder || 'North Valley Medical Center'}`);
    console.log(`[CONFIG] Pre-Analysis   : ${activeFields.length} active fields (${allFields.length - activeFields.length} temporarily commented out)`);
    console.log(`[CONFIG] Post-Analysis  : ${postFieldsToVerify.length > 0 ? `${postFieldsToVerify.length} fields` : 'None (Pre-Analysis only mode)'}`);
    console.log('='.repeat(70) + '\n');

    if (isFirstPatient) {
      console.log('[STEP 1] Navigating to portal & validating login session...');
      await loginPage.navigateTo(ref.application.url);
      await loginPage.loginWithMicrosoft();
    } else {
      console.log('[STEP 1] Returning to Document Center for next patient...');
      await loginPage.navigateTo(ref.application.url);
      await page.waitForTimeout(3000);
    }

    console.log('\n[STEP 2] Locating folder and patient document...');
    const folderName = ref.folder || 'North Valley Medical Center';
    await settingsPage.pinFolder(folderName);
    await openFolderPath(docCenterPage, folderName, ref.subfolder);

    console.log(`\n[STEP 3] Opening document for "${ref.patient}"...`);
    await docCenterPage.clickAnalyzeDocument(ref.patient, ref.actions ? ref.actions.analyzeButton : null);

    console.log('\n[STEP 4] Clicking "Digitize this Form"...');
    await docViewPage.clickDigitizeForm();

    let sectionResults = [];
    if (ref.sections && ref.sections.length > 0) {
      console.log('\n[STEP 5] Validating form sections...');
      sectionResults = await digitizedFormPage.validateSections(ref.sections);
    }

    const { runPre, runPost } = await resolveAnalysisMode(
      digitizedFormPage,
      ref.patient,
      isPostOnly,
      postFieldsToVerify.length > 0,
      promptUser
    );

    let preResults = [];
    if (runPre) {
      console.log('\n[STEP 6] Validating Pre-Analysis Form Fields...');
      preResults = await digitizedFormPage.validatePreAnalysisFields(ref.preAnalysis.fields);
    } else {
      console.log('\n[PRE-ANALYSIS SKIPPED] Running in Post-Analysis Only Mode.');
    }

    let postResults = { totalSupportingDocs: 0, fieldResults: [] };
    if (runPost) {
      console.log('\n[STEP 7] Executing Magic Pen & Post-Analysis validation...');
      console.log('[INFO] Post-Analysis may take 6 to 7 minutes depending on the form fields and sections. Please wait...');
      const penClicked = await digitizedFormPage.clickMagicPen();
      if (penClicked) {
        postResults = await digitizedFormPage.validatePostAnalysisFields(postFieldsToVerify);
      } else {
        console.log('[POST-ANALYSIS SKIPPED] Magic Pen is not available on this document.');
      }
    } else {
      const reason = postFieldsToVerify.length === 0
        ? 'Reference data contains Pre-Analysis only.'
        : 'Skipped by selected analysis mode.';
      console.log(`\n[POST-ANALYSIS SKIPPED] ${reason}`);
    }

    const folderSlugParts = [folderName, ...String(ref.subfolder || '').split(/\s*[>/]\s*/).filter(Boolean)].map(slugifyName);
    const targetReportPath = reportPath || path.join(txtReportDir, ...folderSlugParts, fileName.replace(/(_reference)?\.json$/i, '_report.txt'));
    const targetHtmlPath = htmlReportPath || path.join(htmlReportDir, ...folderSlugParts, fileName.replace(/(_reference)?\.json$/i, '_report.html'));
    const summaryRow = buildSummaryRow(ref.patient, preResults, postResults, targetHtmlPath);

    printPatientSummary(summaryRow, targetReportPath, targetHtmlPath);
    savePatientReports({
      patient: ref.patient,
      document: ref.document,
      folder: ref.subfolder ? `${folderName} > ${ref.subfolder}` : folderName,
      sectionResults,
      preResults,
      postResults,
      terminalLines,
      reportPath: targetReportPath,
      htmlReportPath: targetHtmlPath,
    });

    return summaryRow;
  });

  return logger.run();
}

async function verifyLivePatient(page, folderPathInput, patientName, alreadyInFolder, availablePatients) {
  const folderPathParts = Array.isArray(folderPathInput) ? folderPathInput : [folderPathInput];
  const folderName = folderPathParts[0];
  const subfolderParts = folderPathParts.slice(1);

  const matchedRef = findMatchingReference(availablePatients, folderName, subfolderParts, patientName);
  if (matchedRef) {
    console.log(`\n[LIVE -> REFERENCE MATCH] Using saved reference file: ${matchedRef.fileName}`);
    return verifyPatient(page, matchedRef, false, true);
  }

  const folderSlugParts = folderPathParts.map(slugifyName);
  const patientSlug = slugifyName(patientName);
  const reportPath = path.join(txtReportDir, ...folderSlugParts, `${patientSlug}_report.txt`);
  const htmlReportPath = path.join(htmlReportDir, ...folderSlugParts, `${patientSlug}_report.html`);

  const logger = captureConsole(async (terminalLines) => {
    const loginPage = new LoginPage(page);
    const docCenterPage = new DocumentCenterPage(page);
    const docViewPage = new DocumentViewPage(page);
    const digitizedFormPage = new DigitizedFormPage(page);

    console.log('\n' + '#'.repeat(70));
    console.log(`  STARTING LIVE GENERIC VERIFICATION: ${patientName.toUpperCase()}`);
    console.log('#'.repeat(70));
    console.log('[CONFIG] Mode           : Dynamic Generic Live Verification');
    console.log(`[CONFIG] Patient Target : ${patientName}`);
    console.log(`[CONFIG] Folder Path    : ${folderPathParts.join(' > ')}`);
    console.log('='.repeat(70) + '\n');

    if (!alreadyInFolder) {
      console.log('[STEP 1] Returning to Document Center for next patient...');
      await loginPage.navigateTo(APP_URL);
      await page.waitForTimeout(2000);
      console.log('\n[STEP 2] Opening folder and locating patient document...');
      await openFolderPath(docCenterPage, folderName, subfolderParts.join(' / '));
    } else {
      console.log(`[STEP 2] Already inside folder "${folderPathParts.join(' > ')}".`);
    }

    console.log(`\n[STEP 3] Opening document for "${patientName}"...`);
    await docCenterPage.clickAnalyzeDocument(patientName, null);

    console.log('\n[STEP 4] Checking for "Digitize this Form" button...');
    if (!(await docViewPage.hasDigitizeButton(20000))) {
      console.log(`[SKIPPED — NO DIGITIZED FORM] "Digitize this Form" is not available on the live site for "${patientName}" (PDF / Chat-only document).`);
      savePatientReports({
        patient: patientName,
        document: patientName,
        folder: folderPathParts.join(' > '),
        terminalLines,
        reportPath,
        htmlReportPath,
      });
      return buildSummaryRow(`${patientName} (No Form)`, [], { fieldResults: [] }, htmlReportPath);
    }

    await docViewPage.clickDigitizeForm();

    console.log('\n[STEP 5] Discovering & validating live form sections...');
    let sectionResults = await digitizedFormPage.discoverLiveSections();
    if (sectionResults.length === 0) {
      sectionResults = await digitizedFormPage.validateSections(DEFAULT_SECTIONS);
    }

    const isPostOnly = process.argv.includes('--post-only') || process.env.POST_ONLY === 'true';
    const { runPre, runPost } = await resolveAnalysisMode(digitizedFormPage, patientName, isPostOnly, true, true);
    const discoveredPreFields = await digitizedFormPage.discoverLivePreFields(sectionResults);

    let preResults = [];
    if (runPre) {
      console.log(`\n[STEP 6] Validating Pre-Analysis Form Fields (${discoveredPreFields.length} discovered)...`);
      preResults = await digitizedFormPage.validatePreAnalysisFields(discoveredPreFields);
    } else {
      console.log('\n[PRE-ANALYSIS SKIPPED] Running in Post-Analysis Only Mode.');
    }

    let postResults = { totalSupportingDocs: 0, fieldResults: [] };
    let discoveredPostFields = [];
    if (runPost) {
      console.log('\n[STEP 7] Checking Magic Pen & Post-Analysis validation...');
      console.log('[INFO] Post-Analysis may take 6 to 7 minutes depending on the form fields and sections. Please wait...');
      if (await digitizedFormPage.clickMagicPen()) {
        discoveredPostFields = await digitizedFormPage.discoverLivePostFields(discoveredPreFields);
        postResults = await digitizedFormPage.validatePostAnalysisFields(discoveredPostFields);
      } else {
        console.log('[POST-ANALYSIS SKIPPED] Magic Pen is not available on this document.');
      }
    } else {
      console.log('\n[POST-ANALYSIS SKIPPED] Skipped by selected analysis mode (Pre-Analysis Only).');
    }

    const generatedRefPath = saveDraftReference(dataDir, folderPathParts, patientName, sectionResults, discoveredPreFields, discoveredPostFields);
    console.log(`\n[REFERENCE SAVED] Draft reference JSON created: ${generatedRefPath}`);

    const summaryRow = buildSummaryRow(patientName, preResults, postResults, htmlReportPath);
    printPatientSummary(summaryRow, reportPath, htmlReportPath);
    savePatientReports({
      patient: patientName,
      document: patientName,
      folder: folderPathParts.join(' > '),
      sectionResults,
      preResults,
      postResults,
      terminalLines,
      reportPath,
      htmlReportPath,
    });

    return summaryRow;
  });

  return logger.run();
}

async function runLiveExplorer(page, availablePatients, state) {
  const loginPage = new LoginPage(page);
  const settingsPage = new SettingsPage(page);
  const docCenterPage = new DocumentCenterPage(page);

  console.log('[STEP 1] Navigating to portal & validating login session...');
  await loginPage.navigateTo(APP_URL);
  await loginPage.loginWithMicrosoft();

  const liveFolders = await settingsPage.getAvailableFolders();
  if (!liveFolders || liveFolders.length === 0) {
    throw new Error('No folders were found in Settings -> Pin Folders on the live site.');
  }
  const [selectedFolder] = await promptLiveSelection('Select Folder from Live Site', liveFolders, false);

  await settingsPage.pinFolder(selectedFolder);
  await docCenterPage.openFolder(selectedFolder);

  const folderPathParts = [selectedFolder];
  let liveDocsInfo = await docCenterPage.getDocumentsWithStatus();
  let selectedPatients = [];

  while (true) {
    if (liveDocsInfo.length === 0) {
      console.log(`\n[INFO] No folders or documents found inside "${folderPathParts.join(' > ')}".`);
      break;
    }

    const hasDocuments = liveDocsInfo.some(d => !d.isFolder);
    const displayLabels = liveDocsInfo.map(d => {
      if (d.isFolder) return `[Folder] ${d.name}`;
      const tags = [];
      if (d.status) tags.push(`Status: ${d.status}`);
      if (d.analyzeDisabled) tags.push('Analyze Disabled');
      return tags.length > 0 ? `${d.name}  [${tags.join(' | ')}]` : d.name;
    });

    const selectedDisplay = await promptLiveSelection(`Select Folder or Patient(s) in "${folderPathParts.join(' > ')}"`, displayLabels, hasDocuments);
    const chosenEntries = selectedDisplay.map(lbl => {
      const idx = displayLabels.indexOf(lbl);
      return idx !== -1 ? liveDocsInfo[idx] : { name: lbl, isFolder: false };
    });

    if (chosenEntries.length === 1 && chosenEntries[0].isFolder) {
      const subName = chosenEntries[0].name;
      await docCenterPage.openSubfolder(subName);
      folderPathParts.push(subName);
      liveDocsInfo = await docCenterPage.getDocumentsWithStatus();
      continue;
    }

    selectedPatients = chosenEntries.filter(e => !e.isFolder).map(e => e.name);
    break;
  }

  const folderSlugParts = folderPathParts.map(slugifyName);
  for (let i = 0; i < selectedPatients.length; i++) {
    const targetPatient = selectedPatients[i];
    const patientSlug = slugifyName(targetPatient);
    state.activePatientConfig = {
      patientName: targetPatient,
      folderName: folderPathParts.join(' > '),
      reportPath: path.join(txtReportDir, ...folderSlugParts, `${patientSlug}_report.txt`),
      htmlReportPath: path.join(htmlReportDir, ...folderSlugParts, `${patientSlug}_report.html`),
    };

    try {
      const result = await verifyLivePatient(page, folderPathParts, targetPatient, i === 0, availablePatients);
      state.pipelineResults.push(result);
      state.lastHtmlReportPath = result.reportFile;
    } catch (patientErr) {
      if (!patientErr.isDisabledOnSite) throw patientErr;
      const noticeLines = [
        '=================================================================',
        `  [SKIPPED — DISABLED ON LIVE SITE] ${targetPatient}`,
        `  Folder : ${folderPathParts.join(' > ')}`,
        `  Reason : ${patientErr.message}`,
        '=================================================================',
      ];
      console.log('\n' + noticeLines.join('\n') + '\n');
      savePatientReports({
        patient: targetPatient,
        document: targetPatient,
        folder: folderPathParts.join(' > '),
        terminalLines: noticeLines,
        reportPath: state.activePatientConfig.reportPath,
        htmlReportPath: state.activePatientConfig.htmlReportPath,
      });
      state.pipelineResults.push(buildSummaryRow(`${targetPatient} (Disabled)`, [], { fieldResults: [] }, state.activePatientConfig.htmlReportPath));
      state.lastHtmlReportPath = state.activePatientConfig.htmlReportPath;
    }

    if (i < selectedPatients.length - 1) {
      console.log(`\n>>> Patient "${targetPatient}" finished. Transitioning to next patient in 3 seconds...\n`);
      await page.waitForTimeout(3000);
    }
  }
}

(async () => {
  const availablePatients = getAvailablePatients(dataDir, txtReportDir, htmlReportDir);
  const isLiveFlag = process.argv.includes('--live');
  const patientArg = process.argv.slice(2).find(arg => !arg.startsWith('--'));

  let useLiveMode = isLiveFlag;
  if (!isLiveFlag && !patientArg && !process.env.PATIENT_REF) {
    console.log('\n============================================================');
    console.log('  DocKnow Automation — Select Execution Mode');
    console.log('============================================================');
    console.log('  1. Saved Reference JSONs (Pre + Post from data/)');
    console.log('  2. Live Site Explorer (Pick Any Folder -> Any Patient)');
    console.log('============================================================');
    const modeAnswer = await askTerminal('\nEnter mode [1 or 2]: ');
    if (modeAnswer === '2' || modeAnswer.toLowerCase() === 'live') {
      useLiveMode = true;
    }
  }

  let patientPipeline = [];
  if (!useLiveMode) {
    const selectedInput = patientArg || process.env.PATIENT_REF || await promptPatientSelection(availablePatients);
    patientPipeline = resolvePatientList(selectedInput, availablePatients);
    console.log('============================================================');
    console.log('  DocKnow Automation — Multi-Patient Sequential Execution');
    console.log(`  Pipeline Queue: ${patientPipeline.map(p => p.fileName).join(' -> ')}`);
    console.log('============================================================\n');
  } else {
    console.log('============================================================');
    console.log('  DocKnow Automation — Live Folder & Patient Explorer');
    console.log('============================================================\n');
  }

  const browser = await launchBrowser({
    headless: process.env.HEADED === 'false',
    slowMo: process.env.SLOW_MO !== undefined ? Number(process.env.SLOW_MO) : 50,
  });
  const { page } = await createContextAndPage(browser, null, 60000);
  console.log('[AUTH] Fresh browser session — manual Microsoft sign-in required.');

  const state = {
    pipelineResults: [],
    activePatientConfig: patientPipeline[0] || {
      patientName: 'Live Patient',
      reportPath: path.join(txtReportDir, 'live_error_report.txt'),
      htmlReportPath: path.join(htmlReportDir, 'live_error_report.html'),
    },
    lastHtmlReportPath: null,
  };

  try {
    if (useLiveMode) {
      await runLiveExplorer(page, availablePatients, state);
    } else {
      for (let i = 0; i < patientPipeline.length; i++) {
        state.activePatientConfig = patientPipeline[i];
        const result = await verifyPatient(page, patientPipeline[i], i === 0);
        state.pipelineResults.push(result);
        state.lastHtmlReportPath = result.reportFile;
        if (i < patientPipeline.length - 1) {
          console.log(`\n>>> Patient "${result.patient}" completed. Transitioning to next patient in 3 seconds...\n`);
          await page.waitForTimeout(3000);
        }
      }
    }

    console.log('\n' + '='.repeat(70));
    console.log('  AUTOMATION PIPELINE COMPLETED — ALL PATIENTS PROCESSED');
    console.log('='.repeat(70));
    console.table(state.pipelineResults);
    console.log('='.repeat(70) + '\n');
    await page.waitForTimeout(3000);
  } catch (err) {
    const bodyText = await page.evaluate(() => (document.body ? document.body.innerText : '')).catch(() => '');
    const currentUrl = page.url();
    const siteDown = isLikelySiteDown(err.message, bodyText);
    const friendlyReason = formatFriendlyError(err, state.activePatientConfig.patientName, currentUrl);

    const errorLines = [
      '=================================================================',
      siteDown
        ? '  [SITE DOWN] DocKnow site is currently down or unreachable.'
        : '  [STOPPED] Verification could not proceed for this document.',
      `  Patient : ${state.activePatientConfig.patientName}`,
      `  URL     : ${currentUrl || APP_URL}`,
      `  Reason  : ${friendlyReason}`,
      '=================================================================',
    ];

    console.error('\n' + errorLines.join('\n') + '\n');

    try {
      const ref = state.activePatientConfig.filePath
        ? JSON.parse(fs.readFileSync(state.activePatientConfig.filePath, 'utf-8'))
        : { patient: state.activePatientConfig.patientName, document: state.activePatientConfig.patientName, folder: state.activePatientConfig.folderName || '' };
      savePatientReports({
        patient: ref.patient,
        document: ref.document,
        folder: ref.folder,
        terminalLines: errorLines,
        reportPath: state.activePatientConfig.reportPath,
        htmlReportPath: state.activePatientConfig.htmlReportPath,
      });
      state.lastHtmlReportPath = state.activePatientConfig.htmlReportPath;
      console.log(`[REPORT] Error HTML report saved to: ${state.lastHtmlReportPath}`);
    } catch (_) { }

    process.exitCode = 1;
  } finally {
    await browser.close();
    console.log('[BROWSER] Browser closed cleanly.');
    if (state.lastHtmlReportPath) {
      console.log(`[REPORT] Opening HTML report in browser: ${state.lastHtmlReportPath}`);
      openHtmlInBrowser(state.lastHtmlReportPath);
    }
  }
})();
