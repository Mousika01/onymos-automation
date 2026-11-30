class BasePage {
  /**
   * @param {import('playwright').Page} page
   */
  constructor(page) {
    this.page = page;
  }

  async waitForNetworkIdle(timeout = 10000) {
    try {
      await this.page.waitForLoadState('networkidle', { timeout });
    } catch {
      // Ignore continuous polling
    }
  }

  async clickElement(locator, options = {}) {
    await locator.waitFor({ state: 'visible', timeout: options.timeout || 15000 });
    await locator.click(options);
  }

  async enterText(locator, text) {
    await locator.waitFor({ state: 'visible', timeout: 15000 });
    await locator.fill('');
    await locator.fill(text);
  }

  async captureStepScreenshot(stepName) {
    const sanitized = stepName.replace(/[^a-zA-Z0-9_-]/g, '_');
    return await this.page.screenshot({
      path: `screenshots/${Date.now()}_${sanitized}.png`,
      fullPage: true,
    });
  }
}

module.exports = BasePage;
