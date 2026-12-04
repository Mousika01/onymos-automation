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
    await this.page.goto(url, { waitUntil: 'load', timeout: 120000 });
    await this.page.waitForTimeout(2000);
  }

  async loginWithMicrosoft() {
    const currentUrl = this.page.url();
    console.log(`[LOGIN] Current URL: ${currentUrl}`);

    const isMicrosoftPage = currentUrl.includes('login.microsoftonline.com') || currentUrl.includes('login.live.com');
    const isDocKnowReady = await this.dashboardIndicator.first().isVisible({ timeout: 6000 }).catch(() => false);

    if (!isMicrosoftPage && isDocKnowReady) {
      console.log('[LOGIN] Already logged in to DocKnow with active session!');
      return;
    }

    console.log('\n' + '-'.repeat(60));
    console.log('[LOGIN] Manual sign-in required.');
    console.log('[LOGIN] Please sign in with Microsoft in the browser (email, password, and MFA/Authenticator).');
    console.log('[LOGIN] Automation will start automatically once the DocKnow dashboard loads...');
    console.log('-'.repeat(60) + '\n');

    const deadline = Date.now() + 600000;
    while (Date.now() < deadline) {
      const remaining = Math.max(1000, deadline - Date.now());
      try {
        await this.page.waitForFunction(() => {
          if (!document.body) return false;
          const isDocKnow = window.location.hostname.includes('demo-docknow.onymos.net');
          const text = document.body.innerText || '';
          const isNotLogin = !text.includes('Sign in to your account');
          const hasDashboard = text.includes('Document Center') ||
                               text.includes('Create New') ||
                               text.includes('Metrics Dashboard');
          return isDocKnow && isNotLogin && hasDashboard;
        }, null, { timeout: remaining, polling: 1000 });
        break;
      } catch (err) {
        const msg = err && err.message ? err.message : '';
        if (msg.includes('Execution context was destroyed') || msg.includes('Cannot find context')) {
          continue;
        }
        throw err;
      }
    }

    await this.page.waitForTimeout(4000);
    console.log('[LOGIN] Microsoft authentication successful!');
  }
}

module.exports = LoginPage;
