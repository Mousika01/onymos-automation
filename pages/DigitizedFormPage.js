const BasePage = require('./BasePage');

class DigitizedFormPage extends BasePage {
  constructor(page) {
    super(page);

    this.digitizedFormHeader = page.getByText('Digitized Form').first();
    this.checkEligibilityButton = page.locator('button:has-text("Check Eligibility")').first();
    this.checkPriorAuthButton = page.locator('button:has-text("Check Prior Auth")').first();
    this.submitButton = page.locator('button:has-text("Submit")').first();
    this.exitButton = page.locator('button:has-text("Exit")').first();
  }

  /**
   * UC03 / Section Validation: Validate all sections up to Ordering Physician Information
   */
  async validateSections(sections) {
    console.log('\n[UC03 / SECTIONS] Validating section headers and structure...');
    const results = [];

    for (const sec of sections) {
      const secLocator = this.page.locator(`text="${sec.name}"`).or(this.page.locator(`:text("${sec.name}")`)).first();
      await secLocator.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => { });
      const isVisible = await secLocator.isVisible({ timeout: 5000 }).catch(() => false);

      results.push({
        id: sec.id,
        name: sec.name,
        isLoaded: isVisible,
        expectedBadgeCount: sec.expectedBadgeCount,
      });

      console.log(`  ${results.length}. Section: "${sec.name}" (Loaded: ${isVisible})`);
    }

    return results;
  }

  /**
   * Helper to ensure a section accordion is expanded if currently collapsed
   */
  async ensureSectionExpanded(sectionName) {
    try {
      const secHeader = this.page.locator(`text="${sectionName}"`).first();
      if (await secHeader.isVisible({ timeout: 1500 }).catch(() => false)) {
        await secHeader.scrollIntoViewIfNeeded().catch(() => { });
        const accordionBtn = secHeader.locator('xpath=ancestor::*[contains(@class, "MuiAccordionSummary") or @role="button" or self::button][1]').first();
        if (await accordionBtn.isVisible({ timeout: 800 }).catch(() => false)) {
          const ariaExpanded = await accordionBtn.getAttribute('aria-expanded');
          if (ariaExpanded === 'false') {
            await accordionBtn.click({ force: true });
            await this.page.waitForTimeout(600);
          }
        }
      }
    } catch (_) { }
  }

  /**
   * Helper to locate an input field by ID, selector, or container
   */
  async findFieldInput(fieldInfo) {
    const isExpectedCheckbox = fieldInfo.type === 'checkbox';
    const isUsableMatch = async (loc, timeoutMs) => {
      if ((await loc.count().catch(() => 0)) === 0) return false;
      await loc.scrollIntoViewIfNeeded({ timeout: timeoutMs }).catch(() => {});
      if (!(await loc.isVisible({ timeout: timeoutMs }).catch(() => false))) return false;
      if (!isExpectedCheckbox) {
        const t = await loc.getAttribute('type').catch(() => '');
        if (t === 'checkbox' || t === 'radio') return false;
      }
      return true;
    };

    if (fieldInfo.selector) {
      const selectors = fieldInfo.selector.split(',').map(s => s.trim()).filter(Boolean);
      for (const sel of selectors) {
        const inputBySel = this.page.locator(sel).first();
        if (await isUsableMatch(inputBySel, 500)) return inputBySel;
      }
    }

    if (fieldInfo.id) {
      const inputById = this.page.locator(`#${fieldInfo.id}`).first();
      if (await isUsableMatch(inputById, 1200)) return inputById;
    }

    if (fieldInfo.label) {
      const inputByLabel = this.page.locator(`.react-aria-ComboBox:has(label:has-text("${fieldInfo.label}")) input`).first();
      if (await isUsableMatch(inputByLabel, 1000)) return inputByLabel;

      const inputByContainer = this.page.locator(`label:has-text("${fieldInfo.label}") input, label:has-text("${fieldInfo.label}") textarea`).first();
      if (await isUsableMatch(inputByContainer, 1000)) return inputByContainer;

      const inputByDivLabel = this.page.locator(`div:has(> label:has-text("${fieldInfo.label}")) input, div:has(> label:has-text("${fieldInfo.label}")) textarea`).first();
      if (await isUsableMatch(inputByDivLabel, 1000)) return inputByDivLabel;

      const inputByDiv = this.page.locator(`div:has-text("${fieldInfo.label}") input, div:has-text("${fieldInfo.label}") textarea`).first();
      if (await isUsableMatch(inputByDiv, 1000)) return inputByDiv;
    }

    return null;
  }

  /**
   * Helper to read checked/unchecked state for standard and custom checkboxes
   */
  async readCheckboxState(inputLocator) {
    let isChecked = await inputLocator.isChecked().catch(() => false);
    if (!isChecked) {
      // Enhanced check for custom React/MUI/Aria checkboxes
      isChecked = await inputLocator.evaluate(el => {
        if (el.checked) return true;
        if (el.getAttribute('aria-checked') === 'true') return true;
        if (el.getAttribute('checked') !== null) return true;
        const parent = el.closest('label, div, span, [role="checkbox"]');
        if (parent) {
          if (parent.querySelector('[data-testid="CheckBoxIcon"], [data-testid="CheckIcon"]')) return true;
          if (parent.classList.contains('Mui-checked') || parent.classList.contains('checked')) return true;
          if (parent.getAttribute('aria-checked') === 'true') return true;
        }
        return false;
      }).catch(() => false);
    }
    return isChecked;
  }

  /**
   * UC04, UC05, UC06, UC07: Common Pre-Analysis Field Validation Engine
   * Validates any patient's initial form fields grouped section-by-section.
   * Reads dynamic actual values directly from the live form (no hardcoding).
   * Reports PASS / FAIL with expected and actual for each individual field.
   */
  async validatePreAnalysisFields(fieldsInput) {
    console.log('\n[PRE-ANALYSIS VALIDATION] (UC04, UC05, UC06, UC07) Checking initial fields before Magic Wand...');
    const results = [];
    let currentSection = '';
    let sectionFieldIdx = 0;

    const fieldsList = Array.isArray(fieldsInput)
      ? fieldsInput
      : Object.entries(fieldsInput).map(([k, v]) => ({ key: k, ...v }));

    for (const field of fieldsList) {
      // Skip commented-out / disabled fields
      if (field.skip === true || field.disabled === true) {
        continue;
      }

      // Group and display by section name as requested
      const fieldSection = field.section || 'General Information';
      if (fieldSection !== currentSection) {
        currentSection = fieldSection;
        sectionFieldIdx = 0;
        console.log('\n' + '='.repeat(65));
        console.log(`  SECTION: ${currentSection.toUpperCase()}`);
        console.log('='.repeat(65));
        await this.ensureSectionExpanded(currentSection);
      }
      sectionFieldIdx++;

      const inputLocator = await this.findFieldInput(field);
      const isVisible = !!inputLocator;
      let actualValue = '';
      let isCheckbox = false;
      let isChecked = false;

      if (isVisible) {
        await inputLocator.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => { });
        const tag = await inputLocator.evaluate(el => el.tagName.toLowerCase()).catch(() => '');
        const type = await inputLocator.getAttribute('type').catch(() => '');
        isCheckbox = type === 'checkbox' || type === 'radio' || field.type === 'checkbox';

        if (isCheckbox) {
          isChecked = await this.readCheckboxState(inputLocator);
          actualValue = isChecked ? 'checked' : 'unchecked';
        } else if (tag === 'input' || tag === 'textarea' || tag === 'select') {
          actualValue = (await inputLocator.inputValue().catch(() => '')) || '';
        } else {
          actualValue = (await inputLocator.innerText().catch(() => '')) || '';
        }
      }

      let valueMatches = false;
      let emptyValid = true;

      if (field.expectedBlank) {
        if (isCheckbox) {
          emptyValid = !isChecked;
        } else {
          emptyValid = actualValue.trim() === '';
        }
        valueMatches = emptyValid;
      } else if (isCheckbox) {
        const expStr = String(field.expected).trim().toLowerCase();
        const expBool = expStr === 'true' || expStr === 'checked' || expStr === 'on' || expStr === 'yes' || field.expected === true;
        valueMatches = isChecked === expBool;
      } else {
        valueMatches = actualValue.trim().toLowerCase() === String(field.expected).trim().toLowerCase();
      }

      let actualError = null;
      if (field.expectedValidationError) {
        const errLoc = this.page.locator(`:text("${field.expectedValidationError}"), :text("cannot be the same"), :text("Please select one option")`).first();
        if (await errLoc.isVisible({ timeout: 1500 }).catch(() => false)) {
          actualError = await errLoc.innerText().catch(() => '');
        }
      }

      const pass = isVisible && valueMatches && (!field.expectedValidationError || !!actualError);

      let failureReason = null;
      if (!isVisible) {
        failureReason = `Structural mismatch: Field element not found or not visible on form (UC07)`;
      } else if (field.expectedBlank && !emptyValid) {
        failureReason = `Empty field mismatch: Expected blank initially before Magic Wand, but found "${actualValue}" (UC06)`;
      } else if (!field.expectedBlank && !valueMatches) {
        failureReason = `Value mismatch: Expected "${field.expected}", but found "${actualValue}" (UC05)`;
      } else if (field.expectedValidationError && !actualError) {
        failureReason = `Expected validation alert "${field.expectedValidationError}", but none was displayed`;
      }

      results.push({
        key: field.key || field.id,
        id: field.id,
        label: field.label,
        section: field.section,
        expected: field.expected,
        actual: actualValue,
        expectedBlank: field.expectedBlank || false,
        pass,
        status: pass ? 'PASS' : 'FAIL',
        failureReason,
        isVisible,
        actualError,
      });

      const statusTag = pass ? '[PASS]' : '[FAIL]';
      const expectedText = field.expectedBlank ? '[BLANK / EMPTY]' : `"${field.expected}"`;
      const actualText = !isVisible
        ? '[NOT FOUND / NOT VISIBLE ON FORM]'
        : (actualValue === '' ? '[BLANK / EMPTY]' : `"${actualValue}"`);

      console.log(`  ${sectionFieldIdx}. Field: "${field.label}" (ID: #${field.id}) ${statusTag}`);
      console.log(`     Expected : ${expectedText}`);
      console.log(`     Actual   : ${actualText}${actualError ? ` (Alert: ${actualError})` : ''}`);
      console.log(`     Status   : ${pass ? 'PASS' : `FAIL — ${failureReason}`}`);
    }

    return results;
  }

  /**
   * Check whether the Magic Pen / Magic Wand button is present and enabled on the Digitized Form.
   */
  async hasMagicPen(timeoutMs = 3000) {
    const specificSelector = [
      'button:has([data-testid="AutoFixNormalOutlinedIcon"])',
      '[data-testid="AutoFixNormalOutlinedIcon"]',
      'button:has(svg[data-testid*="AutoFix"])',
      'button:has-text("Check Prior Auth") + button',
    ].join(', ');

    const btn = this.page.locator(specificSelector).first();
    if (await btn.isVisible({ timeout: timeoutMs }).catch(() => false)) {
      if (await btn.isEnabled().catch(() => true)) return true;
    }

    return await this.page.evaluate(() => {
      const svg = document.querySelector('[data-testid*="AutoFix"], [data-testid*="Magic"], [data-testid*="Pen"]');
      return Boolean(svg);
    }).catch(() => false);
  }

  /**
   * UC08: Click the Magic Pen / Magic Wand button
   */
  async clickMagicPen() {
    console.log('\n[UC08 - ACTION] Locating and clicking Magic Pen button (top right of Digitized Form)...');

    const penSelectors = [
      'button:has([data-testid="AutoFixNormalOutlinedIcon"])',
      '[data-testid="AutoFixNormalOutlinedIcon"]',
      'button:has(svg[data-testid*="AutoFix"])',
      'button:has-text("Check Prior Auth") + button',
      'header button:has(svg)',
    ];

    let clicked = false;
    for (const sel of penSelectors) {
      const btn = this.page.locator(sel).first();
      if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
        const isEnabled = await btn.isEnabled().catch(() => true);
        if (!isEnabled) continue;
        await btn.scrollIntoViewIfNeeded().catch(() => { });
        await btn.click({ force: true });
        console.log(`[UC08 - ACTION] Magic Pen clicked using selector: ${sel}`);
        clicked = true;
        break;
      }
    }

    if (!clicked) {
      clicked = await this.page.evaluate(() => {
        const svg = document.querySelector('[data-testid*="AutoFix"], [data-testid*="Magic"], [data-testid*="Pen"]');
        if (svg) {
          const btn = svg.closest('button') || svg;
          btn.click();
          return true;
        }
        return false;
      });
      if (clicked) console.log('[UC08 - ACTION] Magic Pen clicked via evaluate.');
    }

    if (!clicked) {
      console.log('[UC08 - SKIP] Magic Pen button not available on this form.');
      return false;
    }

    await this.page.waitForTimeout(3000);
    return true;
  }

  /**
   * UC09, UC10, UC11, UC12: Post-Analysis Field Validation
   * Validates multiple candidate values (UC10, UC12) and occurrence counts (UC11)
   */
  async validatePostAnalysisFields(postFieldsDict) {
    console.log('\n[POST-ANALYSIS VALIDATION] (UC09, UC10, UC11, UC12) Validating candidate lists, values, and counts...');
    const results = [];

    const candidateBadges = this.page.locator(
      'button[aria-label="Supporting documentation found!"], [aria-label*="supporting"], #reference-row-0, [id*="reference-row"]'
    );
    const totalSupportingDocs = await candidateBadges.count();
    console.log(`  [POST-ANALYSIS] Total supporting document items detected: ${totalSupportingDocs}`);

    const rawList = Array.isArray(postFieldsDict)
      ? postFieldsDict
      : Object.entries(postFieldsDict).map(([k, v]) => ({ key: k, ...v }));

    // Support Option A (embedded postAnalysis in field) or direct field format
    const fieldsList = rawList.map(item => {
      if (item.postAnalysis) {
        return {
          id: item.id,
          label: item.label,
          section: item.section,
          selector: item.selector,
          type: item.type,
          ...item.postAnalysis,
        };
      }
      return item;
    });

    let currentSection = '';
    for (const field of fieldsList) {
      const fieldSection = field.section || 'General Information';
      if (fieldSection !== currentSection) {
        currentSection = fieldSection;
        console.log('\n' + '='.repeat(65));
        console.log(`  POST-ANALYSIS SECTION: ${currentSection.toUpperCase()}`);
        console.log('='.repeat(65));
        await this.ensureSectionExpanded(currentSection);
      }

      // Close any open popovers from previous field before proceeding
      await this.page.keyboard.press('Escape').catch(() => { });
      await this.page.waitForTimeout(200);

      const input = await this.findFieldInput(field);
      let currentInputVal = '';
      let isCheckbox = field.type === 'checkbox';

      if (input) {
        await input.scrollIntoViewIfNeeded().catch(() => { });
        const inputType = await input.getAttribute('type').catch(() => '');
        isCheckbox = isCheckbox || inputType === 'checkbox' || inputType === 'radio';

        if (isCheckbox) {
          const isChecked = await this.readCheckboxState(input);
          currentInputVal = isChecked ? 'checked' : 'unchecked';
        } else {
          const tag = await input.evaluate(el => el.tagName.toLowerCase()).catch(() => '');
          if (tag === 'input' || tag === 'textarea' || tag === 'select') {
            currentInputVal = (await input.inputValue().catch(() => '')) || '';
          } else {
            currentInputVal = (await input.innerText().catch(() => '')) || '';
          }

          // Click the field or combobox button to open the candidate list options
          await input.click().catch(() => { });
          await this.page.waitForTimeout(600);
        }
      }

      // Extract candidate items from opened popover, listbox, or container (skip for checkboxes)
      const candidateTexts = (isCheckbox || !input) ? [] : await input.evaluate((inputEl, fieldId) => {
        const items = [];
        const usStates = new Set([
          'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY',
          'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND',
          'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY'
        ]);
        const isStateField = fieldId.toLowerCase().includes('state');
        const isSignatureField = fieldId.toLowerCase().includes('signature');

        let listbox = null;

        // 1. Check aria-controls or aria-owns on the input
        if (inputEl) {
          const controlsId = inputEl.getAttribute('aria-controls') || inputEl.getAttribute('aria-owns');
          if (controlsId) {
            listbox = document.getElementById(controlsId);
          }
        }

        // 2. Check active/visible popover strictly positioned adjacent to THIS input
        if (!listbox && inputEl) {
          const inputRect = inputEl.getBoundingClientRect();
          const nearbyPopovers = Array.from(document.querySelectorAll('.react-aria-Popover, [role="listbox"], [role="dialog"], [data-trigger="ComboBox"]'))
            .filter(el => {
              const rect = el.getBoundingClientRect();
              if (rect.width === 0 || rect.height === 0 || window.getComputedStyle(el).display === 'none') return false;
              // Must be positioned close to this specific input element (below or flipped above, within 120px vertically and 250px horizontally)
              const vertDist = Math.min(Math.abs(rect.top - inputRect.bottom), Math.abs(rect.bottom - inputRect.top));
              const horizDist = Math.abs(rect.left - inputRect.left);
              return vertDist < 120 && horizDist < 250;
            });
          if (nearbyPopovers.length > 0) {
            listbox = nearbyPopovers[nearbyPopovers.length - 1];
          }
        }

        if (listbox) {
          const options = listbox.querySelectorAll('[role="option"], .react-aria-ListBoxItem, [class*="option"], [class*="candidate-item"], li');
          options.forEach(opt => {
            const txt = opt.innerText?.trim();
            // Collect all candidate occurrence items from dropdown
            if (txt) {
              const keepState = isStateField || !usStates.has(txt);
              const keepSignature = isSignatureField || (txt !== 'SIGNED' && txt !== 'UNSIGNED');
              if (keepState && keepSignature) {
                items.push(txt);
              }
            }
          });
        }

        // 3. Also check inside field container if empty
        if (items.length === 0 && inputEl) {
          const box = inputEl.closest('.react-aria-ComboBox, .MuiFormControl-root, div');
          if (box) {
            box.querySelectorAll('[role="option"], .react-aria-ListBoxItem, [class*="candidate"]').forEach(el => {
              const txt = el.innerText?.trim();
              if (txt && txt.length > 0 && txt.length < 50) {
                const keepState = isStateField || !usStates.has(txt);
                const keepSignature = isSignatureField || (txt !== 'SIGNED' && txt !== 'UNSIGNED');
                if (keepState && keepSignature) {
                  items.push(txt);
                }
              }
            });
          }
        }

        return items;
      }, field.id).catch(() => []);

      const expectedList = Array.isArray(field.expectedValues) ? field.expectedValues : [];
      const expectedCount = field.expectedCount !== undefined ? field.expectedCount : expectedList.length;
      const hasExpectedMain = field.expected !== undefined;
      const expectedVal = hasExpectedMain ? String(field.expected) : (expectedList.length > 0 ? expectedList[0] : '');

      // Filter out any global states/signatures that might have leaked from other form selects
      const usStatesOnly = new Set([
        'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY',
        'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND',
        'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY'
      ]);
      const isStateField = field.id.toLowerCase().includes('state');
      const isSignatureField = field.id.toLowerCase().includes('signature') || (field.label || '').toLowerCase().includes('signature');
      const cleanCandidates = candidateTexts.filter(c => {
        const trimmed = c.trim();
        if (!isStateField && usStatesOnly.has(trimmed)) return false;
        if (!isSignatureField && (trimmed === 'SIGNED' || trimmed === 'UNSIGNED')) return false;
        return true;
      });

      // 1. Validate main input value against postAnalysis.expected (if configured)
      const mainValueMatches = !hasExpectedMain
        ? true
        : (expectedVal.trim() === ''
          ? currentInputVal.trim() === ''
          : currentInputVal.trim().toLowerCase() === expectedVal.trim().toLowerCase());

      // 2. Match expectedValues 1-to-1 against cleanCandidates so duplicate occurrences are verified
      const remainingActual = cleanCandidates.map(c => c.trim());
      const matchedValues = [];
      const missingValues = [];
      for (const exp of expectedList) {
        const expNorm = String(exp).trim().toLowerCase();
        const matchIdx = remainingActual.findIndex(act => {
          const actNorm = act.toLowerCase();
          return actNorm === expNorm || actNorm.includes(expNorm);
        });
        if (matchIdx !== -1) {
          matchedValues.push(remainingActual[matchIdx]);
          remainingActual.splice(matchIdx, 1);
        } else {
          missingValues.push(exp);
        }
      }

      const allExpectedFound = missingValues.length === 0 && (expectedList.length === 0 || remainingActual.length === 0);

      // 3. UC11: Actual count of candidate options extracted from DOM (must match both expectedCount and expectedValues length)
      const actualCount = cleanCandidates.length;
      const expectedValuesLengthMatches = expectedList.length === 0 || expectedList.length === expectedCount;
      const countMatches = actualCount === expectedCount && expectedValuesLengthMatches;
      const dataMatches = mainValueMatches && allExpectedFound;
      const pass = mainValueMatches && allExpectedFound && countMatches;

      let mismatchType = 'NONE';
      let mismatchReason = '';
      if (!mainValueMatches) {
        mismatchType = 'VALUE_MISMATCH';
        mismatchReason = `Main Value Mismatch: Expected "${expectedVal}", but found "${currentInputVal}".`;
      } else if (!expectedValuesLengthMatches) {
        mismatchType = 'CONFIG_COUNT_MISMATCH';
        mismatchReason = `Expected Values Mismatch: expectedCount is ${expectedCount}, but expectedValues has ${expectedList.length} item(s).`;
      } else if (!allExpectedFound) {
        mismatchType = 'DATA_MISMATCH';
        mismatchReason = `Data Mismatch: Expected candidate values ${JSON.stringify(expectedList)}, but found ${JSON.stringify(cleanCandidates)}.`;
      } else if (!countMatches) {
        mismatchType = 'COUNT_MISMATCH';
        mismatchReason = `Count Mismatch: Expected ${expectedCount} candidates, but found ${actualCount}.`;
      }

      results.push({
        key: field.key || field.id,
        id: field.id,
        label: field.label || field.id,
        section: fieldSection,
        expectedValue: expectedVal,
        expectedValues: expectedList,
        expectedCount: expectedCount,
        actualCount: actualCount,
        matchedValues: matchedValues,
        currentValue: currentInputVal,
        candidateTexts: cleanCandidates,
        mainValueMatches,
        dataMatches,
        countMatches,
        pass: pass,
        mismatchType,
        mismatchReason,
      });

      console.log('\n' + '-'.repeat(55));
      console.log('Post magic-wand:');
      const label = field.label || field.id;
      const foundVal = currentInputVal || '[BLANK / EMPTY]';
      console.log(`${label} expected: ${expectedVal}`);
      console.log(`${label} found: ${foundVal}`);

      console.log(`\n${label} select options expected: ${expectedCount}`);
      console.log(`${label} select options found: ${actualCount}`);

      const maxOptions = Math.max(expectedCount, expectedList.length, actualCount);
      for (let i = 0; i < maxOptions; i++) {
        const expOpt = i < expectedList.length ? expectedList[i] : '[NOT PROVIDED]';
        const actOpt = i < cleanCandidates.length ? cleanCandidates[i] : '[NOT FOUND]';
        console.log(`\n${label} select option ${i + 1} expected: ${expOpt}`);
        console.log(`${label} select option ${i + 1} found: ${actOpt}`);
      }

      if (!pass && mismatchReason) {
        console.log(`\nReason: ${mismatchReason}`);
      }
      console.log(`\nTest : ${pass ? 'Success' : 'Failed'}`);
      console.log('-'.repeat(55));
    }

    return {
      totalSupportingDocs,
      fieldResults: results,
    };
  }

  /**
   * Generic Live Section Discovery: Detect actual section headers present on the live Digitized Form
   */
  async discoverLiveSections() {
    console.log('\n[UC03 / SECTIONS] Discovering live form sections...');

    // Expand any collapsed accordions first so all sections and fields are visible
    await this.page.evaluate(() => {
      document.querySelectorAll('[class*="MuiAccordionSummary"][aria-expanded="false"], button[aria-expanded="false"]').forEach(btn => {
        try { btn.click(); } catch (_) {}
      });
    });
    await this.page.waitForTimeout(800);

    const sectionTitles = await this.page.evaluate(() => {
      const ignore = new Set([
        'Digitized Form',
        'Check Eligibility',
        'Check Prior Auth',
        'Submit',
        'Exit',
        'Document Center',
        'Metrics Dashboard',
        'Home',
        'Settings',
        'Create New',
      ]);
      const titles = [];
      const addTitle = (raw) => {
        const line = String(raw || '').split(/\r?\n/)[0].trim();
        if (!line || line.length < 2 || line.length > 80) return;
        if (/^\d+$/.test(line) || ignore.has(line)) return;
        if (!titles.includes(line)) titles.push(line);
      };

      // 1. MUI AccordionSummary headers
      document.querySelectorAll('[class*="MuiAccordionSummary"]').forEach(el => {
        const heading = el.querySelector('h1, h2, h3, h4, h5, h6, p, span, div') || el;
        addTitle(heading.innerText);
      });

      // 2. Semantic section/heading elements inside the form area
      if (titles.length === 0) {
        const formRoot = document.querySelector('form') || document.body;
        formRoot.querySelectorAll('[id^="section-"] h2, [id^="section-"] h3, section h2, section h3, h2, h3, h4, [role="heading"]').forEach(el => {
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) return;
          // Exclude left navigation sidebar
          if (rect.left < 220) return;
          addTitle(el.innerText);
        });
      }

      return titles;
    });

    const results = sectionTitles.map(name => ({
      id: 'section-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      name,
      isLoaded: true,
    }));

    results.forEach((sec, idx) => {
      console.log(`  ${idx + 1}. Section: "${sec.name}" (Loaded: ${sec.isLoaded})`);
    });

    return results;
  }

  /**
   * Generic Live Discovery: Extract all visible form fields across loaded sections
   * when no static *_reference.json exists for a document.
   */
  async discoverLivePreFields(loadedSections = []) {
    for (const sec of loadedSections) {
      if (sec.isLoaded) {
        await this.ensureSectionExpanded(sec.name);
      }
    }

    const discovered = await this.page.evaluate((sectionNames) => {
      const fields = [];
      const seenIds = new Set();

      // Pre-compute y-positions of discovered section header elements in the form panel
      const headerPositions = [];
      for (const secName of sectionNames) {
        const matchEl = Array.from(document.querySelectorAll('[class*="MuiAccordionSummary"], h1, h2, h3, h4, [role="heading"], p, span, div'))
          .find(el => {
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0 || rect.left < 220) return false;
            const firstLine = (el.innerText || '').split(/\r?\n/)[0].trim();
            return firstLine === secName;
          });
        if (matchEl) {
          headerPositions.push({ name: secName, top: matchEl.getBoundingClientRect().top });
        }
      }
      headerPositions.sort((a, b) => a.top - b.top);

      const inputs = Array.from(document.querySelectorAll('input[id], textarea[id], input[name], textarea[name]'));

      for (const el of inputs) {
        const type = (el.getAttribute('type') || 'text').toLowerCase();
        if (type === 'hidden' || type === 'search') continue;

        const rect = el.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0 && type !== 'checkbox' && type !== 'radio') continue;

        const id = el.id || el.getAttribute('name');
        if (!id || id === 'toggleSwitch' || seenIds.has(id)) continue;
        seenIds.add(id);

        // Find label text near element
        let label = '';
        if (el.id) {
          const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
          if (lbl) label = lbl.innerText?.trim() || '';
        }
        if (!label) {
          const container = el.closest('.MuiFormControl-root, .react-aria-ComboBox, label, div');
          const lbl = container ? container.querySelector('label, span') : null;
          if (lbl && lbl.innerText) label = lbl.innerText.split('\n')[0].trim();
        }
        if (!label) label = id;

        // Determine actual section: 1) enclosing accordion/section, 2) nearest header above input
        let section = 'General Information';
        const accordion = el.closest('.MuiAccordion-root, [class*="MuiAccordion-root"], section, [id^="section-"]');
        if (accordion) {
          const summary = accordion.querySelector('[class*="MuiAccordionSummary"], h1, h2, h3, h4, [role="heading"]');
          const summaryLine = (summary?.innerText || accordion.innerText || '').split(/\r?\n/)[0].trim();
          const matched = sectionNames.find(s => s === summaryLine) || sectionNames.find(s => (accordion.innerText || '').includes(s));
          if (matched) {
            section = matched;
          } else if (summaryLine && summaryLine.length > 1 && summaryLine.length <= 80) {
            section = summaryLine;
          }
        }
        if (section === 'General Information' && headerPositions.length > 0) {
          const above = headerPositions.filter(h => h.top <= rect.top + 10);
          if (above.length > 0) {
            section = above[above.length - 1].name;
          }
        }

        const isCheckbox = type === 'checkbox' || type === 'radio';
        const val = isCheckbox
          ? (el.checked || el.getAttribute('aria-checked') === 'true' ? 'checked' : 'unchecked')
          : (el.value || '');

        const fieldObj = {
          id,
          label,
          section,
          selector: el.id ? `#${el.id}` : `[name="${el.getAttribute('name')}"]`,
          expected: val,
        };
        if (isCheckbox) fieldObj.type = 'checkbox';
        if (!isCheckbox && val.trim() === '') fieldObj.expectedBlank = true;
        fields.push(fieldObj);
      }
      return fields;
    }, loadedSections.map(s => s.name));

    return discovered;
  }

  /**
   * Generic Live Post-Analysis: Inspect fields that have supporting-doc candidates after Magic Pen
   */
  async discoverLivePostFields(preFields = []) {
    const candidateFields = [];
    for (const field of preFields) {
      if (field.type === 'checkbox') continue;
      const input = await this.findFieldInput(field);
      if (!input) continue;

      await input.scrollIntoViewIfNeeded().catch(() => {});
      const currentVal = (await input.inputValue().catch(() => '')) || '';
      await input.click().catch(() => {});
      await this.page.waitForTimeout(450);

      const candidates = await this.page.evaluate((fieldId) => {
        const items = [];
        const inputEl = document.getElementById(fieldId);
        let listbox = null;
        if (inputEl) {
          const controlsId = inputEl.getAttribute('aria-controls') || inputEl.getAttribute('aria-owns');
          if (controlsId) listbox = document.getElementById(controlsId);
        }
        if (!listbox && inputEl) {
          const inputRect = inputEl.getBoundingClientRect();
          const nearby = Array.from(document.querySelectorAll('.react-aria-Popover, [role="listbox"], [role="dialog"], [data-trigger="ComboBox"]'))
            .filter(el => {
              const r = el.getBoundingClientRect();
              if (r.width === 0 || r.height === 0 || window.getComputedStyle(el).display === 'none') return false;
              return Math.abs(r.top - inputRect.bottom) < 120 && Math.abs(r.left - inputRect.left) < 250;
            });
          if (nearby.length > 0) listbox = nearby[nearby.length - 1];
        }
        if (listbox) {
          listbox.querySelectorAll('[role="option"], .react-aria-ListBoxItem, [class*="option"], [class*="candidate-item"], li').forEach(opt => {
            const txt = opt.innerText?.trim();
            if (txt) items.push(txt);
          });
        }
        return items;
      }, field.id);

      await this.page.keyboard.press('Escape').catch(() => {});
      candidateFields.push({
        ...field,
        postAnalysis: {
          expected: currentVal,
          expectedCount: candidates.length,
          expectedValues: candidates,
        },
      });
    }
    return candidateFields;
  }
}

module.exports = DigitizedFormPage;
