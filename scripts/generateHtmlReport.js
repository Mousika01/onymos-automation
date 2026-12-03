/**
 * generateHtmlReport.js — Generates a visual HTML verification report
 * with color-coded Green (PASS) / Red (FAIL) badges, icons, and filter controls.
 *
 * Can be called programmatically from run_verification.js or run directly on a .txt report:
 *   node scripts/generateHtmlReport.js report/maddie_johnson_report.txt
 */

const fs = require('fs');
const path = require('path');

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTerminalLogHtml(lines) {
  return (lines || [])
    .map(line => {
      const escaped = escapeHtml(line);
      if (/\[PASS\]|Status\s*:\s*PASS|Test\s*:\s*Success/i.test(line)) {
        return `<div class="log-line log-pass">${escaped}</div>`;
      }
      if (/\[FAIL\]|Status\s*:\s*FAIL|Test\s*:\s*Failed|^Reason:|\[ERROR\]/i.test(line)) {
        return `<div class="log-line log-fail">${escaped}</div>`;
      }
      if (/^={5,}|^#{5,}|^\[STEP \d+\]|^Post magic-wand:/i.test(line.trim())) {
        return `<div class="log-line log-head">${escaped}</div>`;
      }
      return `<div class="log-line">${escaped || '&nbsp;'}</div>`;
    })
    .join('\n');
}

function buildHtmlReport(data) {
  const {
    patient = 'Unknown Patient',
    document = '',
    folder = '',
    timestamp = new Date().toISOString(),
    sectionResults = [],
    preResults = [],
    postResults = { totalSupportingDocs: 0, fieldResults: [] },
    terminalLines = [],
  } = data;

  const preTotal = preResults.length;
  const prePassed = preResults.filter(r => r.pass).length;
  const preFailed = preTotal - prePassed;

  const postList = postResults.fieldResults || [];
  const postTotal = postList.length;
  const postPassed = postList.filter(r => r.pass).length;
  const postFailed = postTotal - postPassed;

  const totalFailed = preFailed + postFailed;
  const totalChecked = preTotal + postTotal;
  const totalPassed = prePassed + postPassed;
  const overallPass = totalChecked > 0 && totalFailed === 0;

  const sectionRowsHtml = sectionResults
    .map((sec, idx) => {
      const badge = sec.isLoaded
        ? '<span class="badge badge-pass">✅ LOADED</span>'
        : '<span class="badge badge-fail">❌ MISSING</span>';
      return `
        <tr class="${sec.isLoaded ? 'row-pass' : 'row-fail'}">
          <td>${idx + 1}</td>
          <td><strong>${escapeHtml(sec.name || sec.id)}</strong></td>
          <td><code>${escapeHtml(sec.id)}</code></td>
          <td>${badge}</td>
        </tr>`;
    })
    .join('');

  function groupBySection(items) {
    const groups = new Map();
    for (const item of items) {
      const sec = item.section || 'General Information';
      if (!groups.has(sec)) groups.set(sec, []);
      groups.get(sec).push(item);
    }
    return Array.from(groups.entries());
  }

  const preSectionsHtml = groupBySection(preResults)
    .map(([secName, items]) => {
      const secPassed = items.filter(r => r.pass).length;
      const secFailed = items.length - secPassed;
      const secBadge = secFailed === 0
        ? `<span class="badge badge-pass">✅ ${secPassed} / ${items.length} Passed</span>`
        : `<span class="badge badge-fail">❌ ${secFailed} Failed (${secPassed}/${items.length} Passed)</span>`;

      const rowsHtml = items
        .map((r, idx) => {
          const statusClass = r.pass ? 'row-pass' : 'row-fail';
          const badge = r.pass
            ? '<span class="badge badge-pass">✅ PASS</span>'
            : '<span class="badge badge-fail">❌ FAIL</span>';
          const expText = r.expectedBlank ? '[BLANK / EMPTY]' : (r.expected ?? '');
          const actText = !r.isVisible
            ? '[NOT FOUND / NOT VISIBLE]'
            : (r.actual === '' ? '[BLANK / EMPTY]' : (r.actual ?? ''));
          const reasonHtml = r.pass
            ? '<span class="muted">—</span>'
            : `<span class="reason-text">${escapeHtml(r.failureReason || 'Mismatch')}</span>`;
          return `
            <tr class="filter-item ${statusClass}" data-status="${r.pass ? 'pass' : 'fail'}">
              <td>${idx + 1}</td>
              <td><strong>${escapeHtml(r.label || r.id)}</strong><div class="sub-id">#${escapeHtml(r.id)}</div></td>
              <td><code>${escapeHtml(expText)}</code></td>
              <td><code>${escapeHtml(actText)}</code>${r.actualError ? `<div class="alert-chip">⚠️ ${escapeHtml(r.actualError)}</div>` : ''}</td>
              <td>${badge}</td>
              <td>${reasonHtml}</td>
            </tr>`;
        })
        .join('');

      return `
        <div class="section-group">
          <div class="section-group-header">
            <h3>${escapeHtml(secName)}</h3>
            ${secBadge}
          </div>
          <table>
            <thead>
              <tr><th>#</th><th>Field</th><th>Expected</th><th>Actual</th><th>Status</th><th>Reason</th></tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>`;
    })
    .join('');

  const postSectionsHtml = groupBySection(postList)
    .map(([secName, items]) => {
      const secPassed = items.filter(f => f.pass).length;
      const secFailed = items.length - secPassed;
      const secBadge = secFailed === 0
        ? `<span class="badge badge-pass">✅ ${secPassed} / ${items.length} Passed</span>`
        : `<span class="badge badge-fail">❌ ${secFailed} Failed (${secPassed}/${items.length} Passed)</span>`;

      const cardsHtml = items
        .map((f, idx) => {
          const label = f.label || f.id;
          const badge = f.pass
            ? '<span class="badge badge-pass">✅ SUCCESS</span>'
            : '<span class="badge badge-fail">❌ FAILED</span>';
          const cardClass = f.pass ? 'card-pass' : 'card-fail';

          const expOpts = f.expectedValues || [];
          const actOpts = f.candidateTexts || [];
          const maxOpts = Math.max(f.expectedCount || 0, expOpts.length, actOpts.length);
          let optionsRows = '';
          for (let i = 0; i < maxOpts; i++) {
            const expOpt = i < expOpts.length ? expOpts[i] : '[NOT PROVIDED]';
            const actOpt = i < actOpts.length ? actOpts[i] : '[NOT FOUND]';
            const optMatch =
              i < expOpts.length &&
              i < actOpts.length &&
              actOpt.toLowerCase().includes(String(expOpt).trim().toLowerCase());
            optionsRows += `
              <tr class="${optMatch ? 'row-pass' : 'row-fail'}">
                <td>Option ${i + 1}</td>
                <td><code>${escapeHtml(expOpt)}</code></td>
                <td><code>${escapeHtml(actOpt)}</code></td>
                <td>${optMatch ? '<span class="icon-pass">✅</span>' : '<span class="icon-fail">❌</span>'}</td>
              </tr>`;
          }

          const mainMatch = f.mainValueMatches !== false;
          const countMatch = f.countMatches !== false;

          return `
            <div class="post-card filter-item ${cardClass}" data-status="${f.pass ? 'pass' : 'fail'}">
              <div class="post-card-header">
                <div>
                  <span class="index-chip">#${idx + 1}</span>
                  <strong>${escapeHtml(label)}</strong>
                  <span class="sub-id">(#${escapeHtml(f.id)})</span>
                </div>
                ${badge}
              </div>
              <div class="post-metrics">
                <div class="metric-box ${mainMatch ? 'metric-pass' : 'metric-fail'}">
                  <span class="metric-label">Field Value</span>
                  <span>Expected: <code>${escapeHtml(f.expectedValue ?? '')}</code></span>
                  <span>Found: <code>${escapeHtml(f.currentValue || '[BLANK / EMPTY]')}</code> ${mainMatch ? '✅' : '❌'}</span>
                </div>
                <div class="metric-box ${countMatch ? 'metric-pass' : 'metric-fail'}">
                  <span class="metric-label">Select Options Count</span>
                  <span>Expected: <strong>${escapeHtml(f.expectedCount)}</strong></span>
                  <span>Found: <strong>${escapeHtml(f.actualCount)}</strong> ${countMatch ? '✅' : '❌'}</span>
                </div>
              </div>
              ${maxOpts > 0 ? `
              <table class="mini-table">
                <thead>
                  <tr><th>Option</th><th>Expected</th><th>Found</th><th>Match</th></tr>
                </thead>
                <tbody>${optionsRows}</tbody>
              </table>` : ''}
              ${!f.pass && f.mismatchReason ? `<div class="reason-banner">❌ ${escapeHtml(f.mismatchReason)}</div>` : ''}
            </div>`;
        })
        .join('');

      return `
        <div class="section-group">
          <div class="section-group-header">
            <h3>${escapeHtml(secName)}</h3>
            ${secBadge}
          </div>
          ${cardsHtml}
        </div>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>DocKnow Verification Report — ${escapeHtml(patient)}</title>
  <style>
    :root {
      --bg: #f8fafc;
      --card: #ffffff;
      --text: #0f172a;
      --muted: #64748b;
      --border: #e2e8f0;
      --pass-bg: #ecfdf5;
      --pass-border: #86efac;
      --pass-text: #15803d;
      --fail-bg: #fef2f2;
      --fail-border: #fca5a5;
      --fail-text: #b91c1c;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    .container { max-width: 1200px; margin: 0 auto; }
    .header {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 20px 24px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
      margin-bottom: 20px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.05);
    }
    .header h1 { margin: 0 0 6px 0; font-size: 22px; }
    .meta { color: var(--muted); font-size: 13px; }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 14px;
      margin-bottom: 22px;
    }
    .kpi {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 16px;
    }
    .kpi-title { font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); }
    .kpi-value { font-size: 26px; font-weight: 700; margin-top: 4px; }
    .kpi-sub { font-size: 13px; margin-top: 4px; }
    .pass-text { color: var(--pass-text); font-weight: 600; }
    .fail-text { color: var(--fail-text); font-weight: 600; }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      white-space: nowrap;
    }
    .badge-lg { padding: 8px 16px; font-size: 14px; }
    .badge-pass { background: var(--pass-bg); color: var(--pass-text); border: 1px solid var(--pass-border); }
    .badge-fail { background: var(--fail-bg); color: var(--fail-text); border: 1px solid var(--fail-border); }
    .toolbar {
      display: flex;
      gap: 10px;
      margin-bottom: 18px;
      flex-wrap: wrap;
      align-items: center;
    }
    .filter-radio {
      position: absolute;
      opacity: 0;
      pointer-events: none;
    }
    .btn {
      border: 1px solid var(--border);
      background: var(--card);
      color: var(--text);
      padding: 8px 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      user-select: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    #filter-all:checked ~ .toolbar label[for="filter-all"],
    #filter-fail:checked ~ .toolbar label[for="filter-fail"],
    #filter-pass:checked ~ .toolbar label[for="filter-pass"] {
      background: #0f172a;
      color: #fff;
      border-color: #0f172a;
    }
    #filter-fail:checked ~ .report-sections .filter-item[data-status="pass"],
    #filter-pass:checked ~ .report-sections .filter-item[data-status="fail"] {
      display: none !important;
    }
    #filter-fail:checked ~ .report-sections .form-sections-card[data-has-fail="false"] {
      display: none !important;
    }
    .section-card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 20px;
      margin-bottom: 20px;
      overflow-x: auto;
    }
    .section-card h2 { margin: 0 0 14px 0; font-size: 17px; }
    .section-group { margin-bottom: 22px; }
    .section-group-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #f1f5f9;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px 14px;
      margin-bottom: 10px;
      gap: 10px;
      flex-wrap: wrap;
    }
    .section-group-header h3 { margin: 0; font-size: 15px; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid var(--border); vertical-align: top; }
    th { background: #f1f5f9; font-weight: 600; font-size: 12px; text-transform: uppercase; color: #334155; }
    tr.row-pass { background: #ffffff; }
    tr.row-fail { background: var(--fail-bg); }
    code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-size: 12px; }
    .sub-id { font-size: 11px; color: var(--muted); }
    .reason-text { color: var(--fail-text); font-size: 12px; font-weight: 500; }
    .alert-chip { margin-top: 4px; font-size: 11px; color: #b45309; background: #fef3c7; padding: 2px 6px; border-radius: 4px; display: inline-block; }
    .post-card {
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 16px;
      margin-bottom: 14px;
    }
    .card-pass { border-left: 5px solid #16a34a; background: #fafffc; }
    .card-fail { border-left: 5px solid #dc2626; background: var(--fail-bg); }
    .post-card-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; gap: 10px; flex-wrap: wrap; }
    .index-chip { background: #e2e8f0; padding: 2px 7px; border-radius: 6px; font-size: 12px; font-weight: 700; margin-right: 6px; }
    .post-metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 10px; margin-bottom: 12px; }
    .metric-box {
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: #fff;
      display: flex;
      flex-direction: column;
      gap: 3px;
      font-size: 13px;
    }
    .metric-pass { border-color: var(--pass-border); }
    .metric-fail { border-color: var(--fail-border); background: #fff5f5; }
    .metric-label { font-size: 11px; text-transform: uppercase; color: var(--muted); font-weight: 700; }
    .mini-table th, .mini-table td { padding: 6px 10px; font-size: 12px; }
    .reason-banner {
      margin-top: 10px;
      padding: 8px 12px;
      border-radius: 6px;
      background: #fee2e2;
      color: var(--fail-text);
      font-size: 13px;
      font-weight: 600;
    }
    details summary { cursor: pointer; font-weight: 600; font-size: 14px; }
    .terminal-log {
      margin-top: 12px;
      background: #0f172a;
      color: #e2e8f0;
      padding: 14px;
      border-radius: 8px;
      font-family: Consolas, Monaco, monospace;
      font-size: 12px;
      max-height: 450px;
      overflow: auto;
    }
    .log-line { white-space: pre-wrap; }
    .log-pass { color: #4ade80; font-weight: 600; }
    .log-fail { color: #f87171; font-weight: 700; }
    .log-head { color: #38bdf8; font-weight: 600; }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div>
        <h1>DocKnow Verification Report — ${escapeHtml(patient)}</h1>
        <div class="meta">
          Document: <strong>${escapeHtml(document || patient)}</strong> &nbsp;|&nbsp;
          Folder: <strong>${escapeHtml(folder || 'North Valley Medical Center')}</strong> &nbsp;|&nbsp;
          Generated: ${escapeHtml(timestamp)}
        </div>
      </div>
      <div>
        ${overallPass
          ? '<span class="badge badge-lg badge-pass">✅ ALL CHECKS PASSED</span>'
          : `<span class="badge badge-lg badge-fail">❌ ${totalFailed} FAILED</span>`}
      </div>
    </div>

    <div class="summary-grid">
      <div class="kpi">
        <div class="kpi-title">Overall Result</div>
        <div class="kpi-value ${overallPass ? 'pass-text' : 'fail-text'}">${totalPassed} / ${totalChecked}</div>
        <div class="kpi-sub"><span class="pass-text">✅ ${totalPassed} Passed</span> &nbsp; <span class="fail-text">❌ ${totalFailed} Failed</span></div>
      </div>
      <div class="kpi">
        <div class="kpi-title">Pre-Analysis Fields</div>
        <div class="kpi-value">${preTotal}</div>
        <div class="kpi-sub"><span class="pass-text">✅ ${prePassed} Passed</span> &nbsp; <span class="fail-text">❌ ${preFailed} Failed</span></div>
      </div>
      <div class="kpi">
        <div class="kpi-title">Post-Analysis (Magic Wand)</div>
        <div class="kpi-value">${postTotal}</div>
        <div class="kpi-sub"><span class="pass-text">✅ ${postPassed} Passed</span> &nbsp; <span class="fail-text">❌ ${postFailed} Failed</span></div>
      </div>
      <div class="kpi">
        <div class="kpi-title">Form Sections Loaded</div>
        <div class="kpi-value">${sectionResults.filter(s => s.isLoaded).length} / ${sectionResults.length}</div>
        <div class="kpi-sub">Supporting Docs Detected: <strong>${postResults.totalSupportingDocs || 0}</strong></div>
      </div>
    </div>

    <input class="filter-radio" type="radio" name="report-filter" id="filter-all" checked onchange="syncFilterGroups()" />
    <input class="filter-radio" type="radio" name="report-filter" id="filter-fail" onchange="syncFilterGroups()" />
    <input class="filter-radio" type="radio" name="report-filter" id="filter-pass" onchange="syncFilterGroups()" />

    <div class="toolbar">
      <strong>Filter Results:</strong>
      <label class="btn" for="filter-all">All (${totalChecked})</label>
      <label class="btn" for="filter-fail">❌ Failed Only (${totalFailed})</label>
      <label class="btn" for="filter-pass">✅ Passed Only (${totalPassed})</label>
    </div>

    <div class="report-sections">
      ${sectionResults.length > 0 ? `
      <div class="section-card form-sections-card" data-has-fail="${sectionResults.some(s => !s.isLoaded)}">
        <h2>Form Sections</h2>
        <table>
          <thead><tr><th>#</th><th>Section</th><th>ID</th><th>Status</th></tr></thead>
          <tbody>${sectionRowsHtml}</tbody>
        </table>
      </div>` : ''}

      ${preTotal > 0 ? `
      <div class="section-card filterable-card">
        <h2>Pre-Analysis Field Validation (By Section)</h2>
        ${preSectionsHtml}
      </div>` : ''}

      ${postTotal > 0 ? `
      <div class="section-card filterable-card">
        <h2>Post-Analysis Validation (Magic Wand — By Section)</h2>
        ${postSectionsHtml}
      </div>` : ''}
    </div>

    ${terminalLines.length > 0 ? `
    <div class="section-card">
      <details>
        <summary>Full Execution Log (${terminalLines.length} lines — Pass/Fail highlighted)</summary>
        <div class="terminal-log">${formatTerminalLogHtml(terminalLines)}</div>
      </details>
    </div>` : ''}
  </div>

  <script>
    function syncFilterGroups() {
      const mode = document.getElementById('filter-fail').checked
        ? 'fail'
        : (document.getElementById('filter-pass').checked ? 'pass' : 'all');

      document.querySelectorAll('.section-group').forEach(group => {
        const items = group.querySelectorAll('.filter-item');
        const visibleCount = Array.from(items).filter(el => {
          return mode === 'all' || el.getAttribute('data-status') === mode;
        }).length;
        group.classList.toggle('hidden', visibleCount === 0);
      });

      document.querySelectorAll('.filterable-card').forEach(card => {
        const visibleGroups = card.querySelectorAll('.section-group:not(.hidden)').length;
        card.classList.toggle('hidden', visibleGroups === 0);
      });
    }
  </script>
</body>
</html>`;
}

function generateHtmlReport(data, htmlPath) {
  const dir = path.dirname(htmlPath);
  fs.mkdirSync(dir, { recursive: true });
  const html = buildHtmlReport(data);
  fs.writeFileSync(htmlPath, html, 'utf-8');
  return htmlPath;
}

/**
 * Fallback parser when run standalone on an existing *_report.txt file
 */
function parseTxtReportAndGenerateHtml(txtPath) {
  const raw = fs.readFileSync(txtPath, 'utf-8');
  const lines = raw.split(/\r?\n/);

  let patient = path.basename(txtPath).replace(/_report\.txt$/i, '').replace(/_/g, ' ');
  let document = '';
  let folder = '';
  const postResults = [];
  const preResults = [];

  for (const line of lines) {
    const pMatch = line.match(/^\[CONFIG\]\s+Patient Target\s*:\s*(.+)$/);
    if (pMatch) patient = pMatch[1].trim();
    const dMatch = line.match(/^\[CONFIG\]\s+Document\s*:\s*(.+)$/);
    if (dMatch) document = dMatch[1].trim();
    const fMatch = line.match(/^\[CONFIG\]\s+Folder\s*:\s*(.+)$/);
    if (fMatch) folder = fMatch[1].trim();
  }

  // Parse Post magic-wand blocks from txt
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === 'Post magic-wand:') {
      let label = '';
      let expectedValue = '';
      let currentValue = '';
      let expectedCount = 0;
      let actualCount = 0;
      const expectedValues = [];
      const candidateTexts = [];
      let mismatchReason = '';
      let pass = false;

      for (let j = i + 1; j < lines.length && !lines[j].startsWith('---'); j++) {
        const l = lines[j].trim();
        if (!l) continue;
        const expMain = l.match(/^(.+?)\s+expected:\s*(.*)$/);
        const fndMain = l.match(/^(.+?)\s+found:\s*(.*)$/);
        const expCnt = l.match(/^(.+?)\s+select options expected:\s*(\d+)$/);
        const fndCnt = l.match(/^(.+?)\s+select options found:\s*(\d+)$/);
        const expOpt = l.match(/^(.+?)\s+select option \d+\s+expected:\s*(.*)$/);
        const fndOpt = l.match(/^(.+?)\s+select option \d+\s+found:\s*(.*)$/);

        if (expCnt) { expectedCount = Number(expCnt[2]); }
        else if (fndCnt) { actualCount = Number(fndCnt[2]); }
        else if (expOpt) { if (expOpt[2] !== '[NOT PROVIDED]') expectedValues.push(expOpt[2]); }
        else if (fndOpt) { if (fndOpt[2] !== '[NOT FOUND]') candidateTexts.push(fndOpt[2]); }
        else if (expMain && !label) { label = expMain[1]; expectedValue = expMain[2]; }
        else if (fndMain && label) { currentValue = fndMain[2]; }
        else if (l.startsWith('Reason:')) { mismatchReason = l.replace(/^Reason:\s*/, ''); }
        else if (/^Test\s*:\s*Success$/i.test(l)) { pass = true; }
        else if (/^Test\s*:\s*Failed$/i.test(l)) { pass = false; }
      }

      postResults.push({
        id: label,
        label,
        expectedValue,
        currentValue,
        expectedCount,
        actualCount,
        expectedValues,
        candidateTexts,
        mainValueMatches: currentValue.toLowerCase() === expectedValue.toLowerCase(),
        countMatches: actualCount === expectedCount,
        pass,
        mismatchReason,
      });
    }
  }

  const htmlPath = txtPath
    .replace(/([\\/])txt\1/i, '$1html$1')
    .replace(/\.txt$/i, '.html');
  fs.mkdirSync(path.dirname(htmlPath), { recursive: true });
  return generateHtmlReport(
    {
      patient,
      document,
      folder,
      preResults,
      postResults: { totalSupportingDocs: 0, fieldResults: postResults },
      terminalLines: lines,
    },
    htmlPath
  );
}

if (require.main === module) {
  const targetTxt = process.argv[2];
  if (!targetTxt) {
    console.error('Usage: node scripts/generateHtmlReport.js <path-to-report.txt>');
    process.exit(1);
  }
  const out = parseTxtReportAndGenerateHtml(path.resolve(targetTxt));
  console.log(`HTML report generated: ${out}`);
}

module.exports = {
  buildHtmlReport,
  generateHtmlReport,
  parseTxtReportAndGenerateHtml,
};
