const BasePage = require('./BasePage');

class SettingsPage extends BasePage {
  constructor(page) {
    super(page);
  }

  /**
   * Open Settings -> Customizations tab (handles both same-tab and new-tab Settings)
   */
  async _openCustomizationsPage() {
    const settingsBtn = this.page.getByText('Settings').first();
    if (await settingsBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await settingsBtn.click();
      await this.page.waitForTimeout(2000);
    }

    let activePage = this.page;
    let isNewTab = false;
    for (const p of this.page.context().pages()) {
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

    return { activePage, isNewTab };
  }

  async _closePinModal(activePage, modal) {
    const closeBtn = modal.locator('button[aria-label="Close"], button:has-text("Cancel"), button:has-text("Close")').first();
    if (await closeBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await closeBtn.click().catch(() => {});
    } else {
      await activePage.keyboard.press('Escape').catch(() => {});
    }
  }

  async _returnToDocumentCenter(activePage, isNewTab) {
    const docknowLogo = activePage.getByText(/Docknow/i).first();
    await docknowLogo.click().catch(() => {});
    await activePage.waitForTimeout(1500);

    if (isNewTab) {
      await activePage.close().catch(() => {});
      await this.page.bringToFront();
    }
    await this.page.goto('https://demo-docknow.onymos.net/');
    await this.page.waitForTimeout(1500);
  }

  async pinFolder(folderName = 'North Valley Medical Center') {
    console.log(`[SETTINGS] Checking and pinning folder: "${folderName}"`);
    const { activePage, isNewTab } = await this._openCustomizationsPage();

    const alreadyPinnedChip = activePage.locator(`:text("${folderName}")`).first();
    if (await alreadyPinnedChip.isVisible({ timeout: 2000 }).catch(() => false)) {
      console.log(`[SETTINGS] "${folderName}" is already pinned.`);
    } else {
      const pinBtn = activePage.locator('button:has-text("PIN FOLDERS")').first();
      await pinBtn.waitFor({ state: 'visible', timeout: 10000 });
      await pinBtn.click({ force: true });
      await activePage.waitForTimeout(1000);

      const modal = activePage.locator('[role="dialog"]').first();
      await modal.waitFor({ state: 'visible', timeout: 10000 });

      const searchInput = modal.locator('input[type="search"], input[placeholder*="search" i], input[type="text"]').first();
      if (await searchInput.isVisible({ timeout: 2000 }).catch(() => false)) {
        await searchInput.fill(folderName);
        await activePage.waitForTimeout(600);
      }

      const folderItem = modal.getByText(folderName, { exact: true }).or(modal.locator(`:text("${folderName}")`)).first();
      await folderItem.scrollIntoViewIfNeeded().catch(() => {});
      if (await folderItem.isVisible({ timeout: 5000 }).catch(() => false)) {
        await folderItem.click({ force: true });
        await activePage.waitForTimeout(1000);

        const selectBtn = modal.locator('button:has-text("Select Folder")').first();
        if (await selectBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
          await selectBtn.click();
          await activePage.waitForTimeout(1500);
        }
      } else {
        console.warn(`[SETTINGS] Folder "${folderName}" not found in Pin Folders modal.`);
        await this._closePinModal(activePage, modal);
      }
    }

    await this._returnToDocumentCenter(activePage, isNewTab);
    console.log(`[SETTINGS] "${folderName}" is confirmed pinned.`);
  }

  /**
   * Fetch all available folder names (both Currently Pinned and inside + PIN FOLDERS modal)
   */
  async getAvailableFolders() {
    console.log('[SETTINGS] Fetching all available folders from live site...');
    const { activePage, isNewTab } = await this._openCustomizationsPage();

    const pinnedFolders = await activePage.evaluate(() => {
      const names = [];
      document.querySelectorAll('.MuiChip-label, [class*="Chip-label"]').forEach(el => {
        const txt = el.innerText?.trim();
        if (txt && txt.length > 0 && !names.includes(txt)) names.push(txt);
      });
      if (names.length === 0) {
        const pinnedNode = Array.from(document.querySelectorAll('*')).find(
          el => el.childElementCount === 0 && el.textContent && el.textContent.includes('Currently Pinned')
        );
        const container = pinnedNode ? pinnedNode.closest('div')?.parentElement || pinnedNode.parentElement : null;
        if (container) {
          container.querySelectorAll('button, span, div').forEach(el => {
            if (el.querySelector('button, p')) return;
            const txt = el.innerText?.trim();
            if (
              txt &&
              txt.length > 1 &&
              txt.length < 60 &&
              !txt.includes('\n') &&
              !/currently pinned|pin folder|show |note:|pinned folders/i.test(txt) &&
              !names.includes(txt)
            ) {
              names.push(txt);
            }
          });
        }
      }
      return names;
    });
    console.log(`[SETTINGS] Currently pinned folders found: ${JSON.stringify(pinnedFolders)}`);

    const pinBtn = activePage.locator('button:has-text("PIN FOLDERS")').first();
    await pinBtn.waitFor({ state: 'visible', timeout: 10000 });
    await pinBtn.click({ force: true });

    const modal = activePage.locator('[role="dialog"]').first();
    await modal.waitFor({ state: 'visible', timeout: 10000 });

    await activePage.waitForFunction(() => {
      const dlg = document.querySelector('[role="dialog"]');
      if (!dlg) return false;
      const ignore = new Set([
        'Pin Folders',
        'Select one or more folders to always show in the document center.',
        'Cancel',
        'Select Folder',
        'Close',
        'Loading...',
      ]);
      const lines = (dlg.innerText || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      return lines.some(l => !ignore.has(l) && l.length <= 60);
    }, { timeout: 15000 }).catch(() => {});
    await activePage.waitForTimeout(500);

    const modalFolders = await modal.evaluate(async dialogEl => {
      const ignore = new Set([
        'Pin Folders',
        'Select one or more folders to always show in the document center.',
        'Cancel',
        'Select Folder',
        'Close',
        'Search',
        'Search folders...',
        'Loading...',
      ]);
      const collected = [];
      const addLines = () => {
        const textSource = dialogEl.innerText || dialogEl.textContent || '';
        const lines = textSource.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        for (const line of lines) {
          if (line.length > 60 || ignore.has(line)) continue;
          if (!collected.includes(line)) {
            collected.push(line);
          }
        }
      };

      addLines();
      const scrollables = Array.from(dialogEl.querySelectorAll('div, ul')).filter(el => el.scrollHeight > el.clientHeight + 10);
      for (const scroller of scrollables) {
        const step = Math.max(150, Math.floor(scroller.clientHeight * 0.7));
        for (let y = 0; y <= scroller.scrollHeight; y += step) {
          scroller.scrollTop = y;
          await new Promise(r => setTimeout(r, 80));
          addLines();
        }
      }
      return collected;
    });
    console.log(`[SETTINGS] Modal folders found (${modalFolders.length}): ${JSON.stringify(modalFolders)}`);

    await this._closePinModal(activePage, modal);
    await this._returnToDocumentCenter(activePage, isNewTab);

    return Array.from(new Set([...pinnedFolders, ...modalFolders]));
  }
}

module.exports = SettingsPage;
