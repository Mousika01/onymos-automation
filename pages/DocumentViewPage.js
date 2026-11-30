const BasePage = require('./BasePage');

class DocumentViewPage extends BasePage {
  constructor(page) {
    super(page);
    this.digitizeButton = page.locator(
      'button:has-text("Digitize this Form"), button:has-text("Digitize this form"), button:has-text("Digitize"), :text("Digitize this Form")'
    ).first();
    this.askQuestionButton = page.getByText('Ask a question about your documents').first();
  }

  async verifyDocumentRendered() {
    await this.digitizeButton.waitFor({ state: 'visible', timeout: 90000 });
  }

  async clickDigitizeForm() {
    console.log('[DOC VIEW] Waiting for "Digitize this Form" button...');
    await this.digitizeButton.waitFor({ state: 'visible', timeout: 90000 });
    console.log('[DOC VIEW] Clicking "Digitize this Form"...');
    await this.digitizeButton.click();
    await this.page.waitForTimeout(3000);

    // Wait for Digitized Form view to load
    await this.page.locator(':text("Digitized Form"), [class*="digitize"]').first().waitFor({ state: 'visible', timeout: 30000 });
    console.log('[DOC VIEW] Digitized Form view loaded successfully!');
  }
}

module.exports = DocumentViewPage;
