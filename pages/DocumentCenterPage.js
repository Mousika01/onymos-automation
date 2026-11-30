const BasePage = require('./BasePage');

class DocumentCenterPage extends BasePage {
  constructor(page) {
    super(page);
    this.homeHeading = page.getByText('Home').first();
    this.refreshButton = page.locator('button:has-text("Refresh")').first();
  }

  async openFolder(folderName = 'North Valley Medical Center') {
    console.log(`[DOC CENTER] Opening folder: "${folderName}"`);
    const folderLocator = this.page.getByText('North Valley').first();
    await folderLocator.waitFor({ state: 'visible', timeout: 20000 });
    await folderLocator.click();
    await this.page.waitForTimeout(2000);
    await this.page.waitForSelector(':text("Needs Review"), :text("Maddie Johnson")', { timeout: 20000 }).catch(() => {});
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

    // Scroll into view so the Flare button is fully rendered and clickable
    await docRow.scrollIntoViewIfNeeded();
    await this.page.waitForTimeout(800);

    // Click Analyze Flare icon (the star/sparkle icon button)
    const flareButton = docRow.locator(
      'button:has([data-testid="FlareOutlinedIcon"]), [data-testid="FlareOutlinedIcon"], button:has(svg)'
    ).first();

    await flareButton.waitFor({ state: 'visible', timeout: 15000 });
    console.log(`[DOC CENTER] Clicking Analyze Flare icon for "${documentName}"...`);
    await flareButton.click();
    await this.page.waitForTimeout(3000);
    console.log('[DOC CENTER] Document view opened.');
  }
}

module.exports = DocumentCenterPage;
