# Onymos DocKnow Automation Framework

Automated Playwright verification framework for DocKnow patient forms (Pre-Analysis and Post-Analysis validation with TXT & HTML reporting).

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Download Playwright browser binaries
npx playwright install

# 3. Configure environment variables (optional if using defaults)
cp .env.example .env

# 4. Generate login session (First time only)
node save_login.js
```

## Running Verification

```bash
# Run verification in Live Mode (Pre + Post Analysis)
npm run live
```
