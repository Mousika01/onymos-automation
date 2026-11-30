# 1. Clone repository
git clone https://github.com/Mousika01/onymos-automation.git
cd onymos-automation

# 2. Install dependencies
npm install

# 3. Download Playwright browser binaries
npx playwright install

# 4. Generate login session (First time only)
node save_login.js

# 5. Run the automation verification
npm start
