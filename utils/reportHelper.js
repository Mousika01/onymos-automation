const fs = require('fs');
const path = require('path');
const { generateHtmlReport } = require('../scripts/generateHtmlReport');

function savePatientReports({
  patient,
  document,
  folder,
  sectionResults = [],
  preResults = [],
  postResults = { totalSupportingDocs: 0, fieldResults: [] },
  terminalLines = [],
  reportPath,
  htmlReportPath,
}) {
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.mkdirSync(path.dirname(htmlReportPath), { recursive: true });
  fs.writeFileSync(reportPath, terminalLines.join('\n') + '\n', 'utf-8');
  generateHtmlReport(
    {
      patient,
      document: document || patient,
      folder,
      sectionResults,
      preResults,
      postResults,
      terminalLines,
    },
    htmlReportPath
  );
}

function buildSummaryRow(patient, preResults = [], postResults = { fieldResults: [] }, reportFile = '') {
  const prePassed = preResults.filter(r => r.pass).length;
  const postList = postResults.fieldResults || [];
  const postPassed = postList.filter(r => r.pass).length;
  return {
    patient,
    preTotal: preResults.length,
    prePassed,
    preFailed: preResults.length - prePassed,
    postTotal: postList.length,
    postPassed,
    postFailed: postList.length - postPassed,
    reportFile,
  };
}

function printPatientSummary(summaryRow, reportPath, htmlReportPath) {
  console.log('\n' + '='.repeat(65));
  console.log(`  PATIENT SUMMARY: ${summaryRow.patient.toUpperCase()}`);
  console.log('='.repeat(65));
  console.log(`  Pre-Analysis  -> Checked: ${summaryRow.preTotal} | Passed: ${summaryRow.prePassed} | Failed: ${summaryRow.preFailed}`);
  console.log(`  Post-Analysis -> Checked: ${summaryRow.postTotal} | Passed: ${summaryRow.postPassed} | Failed: ${summaryRow.postFailed}`);
  console.log(`  Text Report   -> ${reportPath}`);
  console.log(`  HTML Report   -> ${htmlReportPath}`);
  console.log('='.repeat(65) + '\n');
}

function isLikelySiteDown(errMsg, bodyText) {
  const msg = String(errMsg || '').toLowerCase();
  const networkDown = /err_name_not_resolved|err_connection_refused|err_connection_timed_out|err_connection_reset|err_internet_disconnected|err_ssl|econnrefused|enotfound|etimedout|net::err_|502 bad gateway|503 service|504 gateway/.test(msg);
  const blankLoadTimeout = /timeout.*exceeded/i.test(msg) && String(bodyText || '').trim().length === 0;
  return networkDown || blankLoadTimeout;
}

function formatFriendlyError(err, patientName, currentUrl = '') {
  if (err && err.isFriendly) {
    return err.message;
  }
  const msg = String((err && err.message) || err || '');
  const lower = msg.toLowerCase();

  if (lower.includes('element is not enabled') || lower.includes('mui-disabled')) {
    return `Action button is disabled on the live site for "${patientName}" (the document may have failed processing or is locked).`;
  }
  if (lower.includes('login.microsoftonline.com') || lower.includes('login.live.com')) {
    return 'Microsoft login session expired or requires sign-in/MFA. Run "node save_login.js" to refresh auth.json.';
  }
  if (lower.includes('target page, context or browser has been closed')) {
    return `Browser window was closed unexpectedly while testing "${patientName}".`;
  }
  if (lower.includes('timeout') && lower.includes('exceeded')) {
    if (lower.includes('digitize')) {
      return `"Digitize this Form" button did not appear in time on the live site for "${patientName}".`;
    }
    if (lower.includes('customizations')) {
      return 'Settings -> Customizations page took too long to load on the live site.';
    }
    if (lower.includes('north valley') || lower.includes('folder')) {
      return 'Target folder did not appear in Document Center in time.';
    }
    return `Page or element took too long to respond on the live site while testing "${patientName}" (URL: ${currentUrl || 'unknown'}).`;
  }
  return msg.split(/\r?\n/)[0].trim() || 'Unexpected error during verification.';
}

module.exports = {
  savePatientReports,
  buildSummaryRow,
  printPatientSummary,
  isLikelySiteDown,
  formatFriendlyError,
};
