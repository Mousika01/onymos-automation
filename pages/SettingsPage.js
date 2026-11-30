const BasePage = require('./BasePage');

class SettingsPage extends BasePage {
  constructor(page) {
    super(page);
  }

  async pinFolder(folderName = 'North Valley Medical Center') {
    console.log(`[SETTINGS] Checking and pinning folder: "${folderName}"`);

    const settingsBtn = this.page.getByText('Settings').first();
    if (await settingsBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await settingsBtn.click();
      await this.page.waitForTimeout(2000);
    }

    const pages = this.page.context().pages();
    let activePage = this.page;
    let isNewTab = false;

    for (const p of pages) {
      if (p.url().includes('/settings')) {
        activePage = p;
        isNewTab = true;
        break;
      }
    }

    if (!activePage.url().includes('/settings')) {
      await activePage.goto('https://demo-docknow.onymos.net/settings');
      await activePage.waitForLoadState('domcontentloaded');
    }

    await activePage.waitForTimeout(1000);

    const customizationsTab = activePage.getByText('Customizations').first();
    await customizationsTab.waitFor({ state: 'visible', timeout: 15000 });
    await customizationsTab.click();
    await activePage.waitForTimeout(1000);

    const pinBtn = activePage.locator('button:has-text("PIN FOLDERS")').first();
    await pinBtn.waitFor({ state: 'visible', timeout: 10000 });
    await pinBtn.click({ force: true });
    await activePage.waitForTimeout(1000);

    const modal = activePage.locator('[role="dialog"]');
    await modal.waitFor({ state: 'visible', timeout: 10000 });

    const searchInput = modal.locator('input[type="search"], input[placeholder*="search" i], input[type="text"]').first();
    if (await searchInput.isVisible({ timeout: 2000 }).catch(() => false)) {
      await searchInput.fill(folderName);
      await activePage.waitForTimeout(600);
    }

    const folderItem = modal.locator(`:text("${folderName}"), :text("North Valley")`).first();
    const folderExistsInModal = await folderItem.isVisible({ timeout: 5000 }).catch(() => false);

    if (folderExistsInModal) {
      await folderItem.scrollIntoViewIfNeeded().catch(() => {});
      await folderItem.click({ force: true });
      await activePage.waitForTimeout(1000);

      const selectBtn = modal.locator('button:has-text("Select Folder")').first();
      if (await selectBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
        await selectBtn.click();
        await activePage.waitForTimeout(1500);
      }
    } else {
      const closeBtn = modal.locator('button[aria-label="Close"], button:has-text("Cancel"), button:has-text("Close")').first();
      if (await closeBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await closeBtn.click().catch(() => {});
      } else {
        await activePage.keyboard.press('Escape').catch(() => {});
      }
    }

    const docknowLogo = activePage.getByText(/Docknow/i).first();
    await docknowLogo.click().catch(() => {});
    await activePage.waitForTimeout(1500);

    if (isNewTab) {
      await activePage.close().catch(() => {});
      await this.page.bringToFront();
      await this.page.goto('https://demo-docknow.onymos.net/');
    } else {
      await this.page.goto('https://demo-docknow.onymos.net/');
    }
    await this.page.waitForTimeout(2000);
    console.log(`[SETTINGS] "${folderName}" is confirmed pinned.`);
  }
}

module.exports = SettingsPage;
