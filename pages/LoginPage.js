const BasePage = require('./BasePage');

class LoginPage extends BasePage {
  constructor(page) {
    super(page);

    this.emailInput = page.locator('input[type="email"], input[name="loginfmt"], #i0116');
    this.nextButton = page.locator('input[type="submit"], #idSIButton9, button:has-text("Next")');
    this.passwordInput = page.locator('input[type="password"], input[name="passwd"], #i0118');
    this.signInButton = page.locator('input[type="submit"], #idSIButton9, button:has-text("Sign in")');
    this.staySignedInYesButton = page.locator('#idSIButton9, button:has-text("Yes"), input[value="Yes"]');
    this.microsoftLoginButton = page.locator('button:has-text("Microsoft"), :text("Sign in with Microsoft"), :text("Login with Microsoft"), button:has-text("Sign in")');
    this.dashboardIndicator = page.locator(':text("North Valley"), :text("Document Center"), :text("Home"), button:has-text("Create New")');
  }

  async navigateTo(url) {
    await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await this.page.waitForTimeout(2000);
  }

  async loginWithMicrosoft(email, password, authFilePath = null) {
    const currentUrl = this.page.url();
    console.log(`[LOGIN] Current URL: ${currentUrl}`);

    const isMicrosoftPage = currentUrl.includes('login.microsoftonline.com') || currentUrl.includes('login.live.com');
    const isDocKnowReady = await this.dashboardIndicator.first().isVisible({ timeout: 6000 }).catch(() => false);

    if (!isMicrosoftPage && isDocKnowReady) {
      console.log('[LOGIN] Already logged in to DocKnow with active session!');
      return;
    }

    if (!isMicrosoftPage) {
      const hasSignInBtn = await this.microsoftLoginButton.first().isVisible({ timeout: 3000 }).catch(() => false);
      if (hasSignInBtn) {
        console.log('[LOGIN] Clicking Microsoft Sign-In button...');
        await this.microsoftLoginButton.first().click();
        await this.page.waitForTimeout(2000);
      } else {
        console.log('[LOGIN] DocKnow page loaded successfully.');
        return;
      }
    }

    console.log('[LOGIN] Entering Microsoft credentials...');

    try {
      await this.emailInput.waitFor({ state: 'visible', timeout: 15000 });
      await this.emailInput.fill(email);
      await this.nextButton.click();
      await this.page.waitForTimeout(1000);
    } catch {}

    try {
      await this.passwordInput.waitFor({ state: 'visible', timeout: 15000 });
      await this.passwordInput.fill(password);
      await this.signInButton.click();
      await this.page.waitForTimeout(1000);
    } catch {}

    try {
      if (await this.staySignedInYesButton.first().isVisible({ timeout: 6000 }).catch(() => false)) {
        await this.staySignedInYesButton.first().click();
      }
    } catch {}

    await this.dashboardIndicator.first().waitFor({ state: 'visible', timeout: 120000 });
    console.log('[LOGIN] Microsoft authentication successful!');

    if (authFilePath) {
      await this.page.context().storageState({ path: authFilePath });
      console.log(`[LOGIN] Saved session to: ${authFilePath}`);
    }
  }
}

module.exports = LoginPage;
