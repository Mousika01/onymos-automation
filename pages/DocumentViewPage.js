const BasePage = require('./BasePage');

class DocumentViewPage extends BasePage {
  constructor(page) {
    super(page);
    this.digitizeButton = page.getByText('Digitize this Form', { exact: true })
      .or(page.locator('button:has-text("Digitize this Form"), button:has-text("Digitize this form")'))
      .first();
    this.askQuestionButton = page.getByText('Ask a question about your documents').first();
  }

  async verifyDocumentRendered() {
    await this.digitizeButton.waitFor({ state: 'visible', timeout: 90000 });
  }

  async hasDigitizeButton(timeoutMs = 20000) {
    return await this.digitizeButton.isVisible({ timeout: timeoutMs }).catch(() => false);
  }

  async clickDigitizeForm() {
    console.log('[DOC VIEW] Waiting for "Digitize this Form" button...');
    await this.digitizeButton.waitFor({ state: 'visible', timeout: 90000 });
    const isEnabled = await this.digitizeButton.isEnabled().catch(() => false);
    if (!isEnabled) {
      const err = new Error('"Digitize this Form" button is disabled on the live site for this document.');
      err.isFriendly = true;
      err.isDisabledOnSite = true;
      throw err;
    }
    console.log('[DOC VIEW] Clicking "Digitize this Form"...');
    await this.digitizeButton.click();
    await this.page.waitForTimeout(3000);

    // Wait for Digitized Form view to load
    await this.page.locator(':text("Digitized Form"), [class*="digitize"]').first().waitFor({ state: 'visible', timeout: 30000 });
    console.log('[DOC VIEW] Digitized Form view loaded successfully!');
  }
}

module.exports = DocumentViewPage;
