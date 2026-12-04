const BasePage = require('./BasePage');

class DocumentCenterPage extends BasePage {
  constructor(page) {
    super(page);
    this.homeHeading = page.getByText('Home').first();
    this.refreshButton = page.locator('button:has-text("Refresh")').first();
  }

  async openFolder(folderName = 'North Valley Medical Center') {
    console.log(`[DOC CENTER] Opening folder: "${folderName}"`);
    const folderLocator = this.page.getByText(folderName, { exact: true }).or(this.page.getByText(folderName)).first();
    await folderLocator.scrollIntoViewIfNeeded().catch(() => {});
    await folderLocator.waitFor({ state: 'visible', timeout: 20000 });
    await folderLocator.click();
    await this.page.waitForTimeout(2000);
    await this.page.waitForSelector('tbody tr, [role="row"], :text("Needs Review")', { timeout: 20000 }).catch(() => {});
  }

  async clickAnalyzeDocument(documentName = 'Maddie Johnson', actionConfig = null) {
    console.log(`[DOC CENTER] Locating row for "${documentName}" (Action config: ${JSON.stringify(actionConfig || {})})...`);

    let docRow = null;

    // UC14 / Shiva Nathan: Support configurable row index if specified
    if (actionConfig && actionConfig.row && typeof actionConfig.row === 'number') {
      const tableRows = this.page.locator('tbody tr, [role="row"]');
      const count = await tableRows.count().catch(() => 0);
      if (count >= actionConfig.row) {
        const candidateRow = tableRows.nth(actionConfig.row - 1);
        const text = await candidateRow.innerText().catch(() => '');
        const targetName = (actionConfig.patientMatch || documentName).toLowerCase();
        if (text.toLowerCase().includes(targetName) || !targetName) {
          docRow = candidateRow;
          console.log(`[DOC CENTER] Row matched by configured row index: ${actionConfig.row}`);
        }
      }
    }

    if (!docRow) {
      const matchText = (actionConfig && actionConfig.patientMatch) ? actionConfig.patientMatch : documentName;
      const rowSelectors = [
        `//tr[contains(., "${matchText}") and not(contains(., "Commonwell"))]`,
        `//tr[contains(., "${matchText}")]`,
      ];

      for (const xpath of rowSelectors) {
        const loc = this.page.locator(`xpath=${xpath}`).first();
        if (await loc.isVisible({ timeout: 2500 }).catch(() => false)) {
          docRow = loc;
          console.log(`[DOC CENTER] Row matched using selector: ${xpath}`);
          break;
        }
      }

      if (!docRow) {
        docRow = this.page.locator('tr').filter({
          hasText: matchText,
          hasNotText: 'Commonwell',
        }).first();
        await docRow.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
      }
    }

    if (!docRow || !(await docRow.isVisible({ timeout: 5000 }).catch(() => false))) {
      const err = new Error(`Document "${documentName}" was not found in the Document Center table on the live site.`);
      err.isFriendly = true;
      throw err;
    }

    // Scroll into view so the Flare button is fully rendered and clickable
    await docRow.scrollIntoViewIfNeeded();
    await this.page.waitForTimeout(800);

    // Click Analyze Flare icon (the star/sparkle icon button in column 4)
    const flareButton = docRow.locator(
      'button:has([data-testid="FlareOutlinedIcon"]), [data-testid="FlareOutlinedIcon"], td:nth-child(4) button, button:has(svg)'
    ).first();

    await flareButton.waitFor({ state: 'visible', timeout: 15000 });
    const isAnalyzeEnabled = await flareButton.isEnabled().catch(() => false);
    if (!isAnalyzeEnabled) {
      const rowInfo = await docRow.evaluate(row => {
        const cells = Array.from(row.querySelectorAll('td, [role="cell"]'));
        return cells[2]?.innerText?.trim() || '';
      }).catch(() => '');
      const statusPart = rowInfo ? ` (Site Status: "${rowInfo}")` : '';
      const err = new Error(`Analyze button is disabled on the live site for "${documentName}"${statusPart}. Cannot analyze this document.`);
      err.isFriendly = true;
      err.isDisabledOnSite = true;
      throw err;
    }

    console.log(`[DOC CENTER] Clicking Analyze Flare icon for "${documentName}"...`);
    await flareButton.click();
    await this.page.waitForTimeout(3000);
    console.log('[DOC CENTER] Document view opened.');
  }

  /**
   * Open a nested subfolder inside the currently opened folder
   */
  async openSubfolder(subfolderName) {
    console.log(`[DOC CENTER] Opening subfolder: "${subfolderName}"`);
    const subLoc = this.page.getByText(subfolderName, { exact: true }).or(this.page.getByText(subfolderName)).first();
    await subLoc.scrollIntoViewIfNeeded().catch(() => {});
    await subLoc.waitFor({ state: 'visible', timeout: 15000 });
    await subLoc.click();
    await this.page.waitForTimeout(2000);
    await this.page.waitForSelector('tbody tr, [role="row"]', { timeout: 15000 }).catch(() => {});
  }

  /**
   * Extract all folder & document entries with status/analyze availability in the currently opened folder
   */
  async getDocumentsWithStatus() {
    await this.page.waitForSelector('tbody tr, [role="row"]', { timeout: 15000 }).catch(() => {});
    await this.page.waitForTimeout(1000);

    return this.page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('tbody tr, [role="row"]'));
      const items = [];
      const seen = new Set();
      for (const row of rows) {
        if (row.closest('thead') || row.querySelector('th')) continue;
        const cells = Array.from(row.querySelectorAll('td, [role="cell"]'));
        const name = (cells[0]?.innerText || row.innerText || '').split('\n')[0].trim();
        if (!name || seen.has(name)) continue;
        seen.add(name);
        const status = (cells[2]?.innerText || '').replace(/\s+/g, ' ').trim();
        const hasFlareIcon = !!row.querySelector('[data-testid="FlareOutlinedIcon"]');
        const isFolder = !hasFlareIcon && !status;
        const analyzeBtn = row.querySelector('button:has([data-testid="FlareOutlinedIcon"]), button');
        const analyzeDisabled = !isFolder && analyzeBtn ? (analyzeBtn.disabled || analyzeBtn.classList.contains('Mui-disabled')) : false;
        items.push({ name, isFolder, status, analyzeDisabled });
      }
      return items;
    });
  }

  /**
   * Extract all document/patient names visible in the currently opened folder
   */
  async getDocumentsInFolder() {
    const items = await this.getDocumentsWithStatus();
    return items.map(i => i.name);
  }
}

module.exports = DocumentCenterPage;
