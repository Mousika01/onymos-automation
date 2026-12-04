# Onymos DocKnow Automation Framework

Automated Playwright verification framework for DocKnow patient forms (Pre-Analysis and Post-Analysis validation with TXT & HTML reporting).

## Prerequisites

- **Node.js** (v18+ recommended)
- **Microsoft Edge** (used by default; automatically falls back to Playwright Chromium if unavailable)

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Download Playwright browser binaries
npx playwright install
```

> **Note:** Every run opens a fresh browser session and pauses at the login screen for manual Microsoft sign-in (email, password, and MFA/Authenticator).

## Running Verification

```bash
# Run verification in Live Mode (Pre + Post Analysis)
npm run live
```

> [!NOTE]
> **Post-Analysis Timing Disclaimer:** Running **Post-Analysis** (Magic Pen) or **Both (Pre + Post Analysis)** can take approximately **6 to 7 minutes** (or longer) to complete, depending on the number of fields and sections in the form. Please wait until the execution finishes.
