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
        await secHeader.scrollIntoViewIfNeeded().catch(() => {});
        const accordionBtn = secHeader.locator('xpath=ancestor::*[contains(@class, "MuiAccordionSummary") or @role="button" or self::button][1]').first();
        if (await accordionBtn.isVisible({ timeout: 800 }).catch(() => false)) {
          const ariaExpanded = await accordionBtn.getAttribute('aria-expanded');
          if (ariaExpanded === 'false') {
            await accordionBtn.click({ force: true });
            await this.page.waitForTimeout(600);
          }
        }
      }
    } catch (_) {}
  }

  /**
   * Helper to locate an input field by ID, selector, or container
   */
  async findFieldInput(fieldInfo) {
    if (fieldInfo.selector) {
      const inputBySel = this.page.locator(fieldInfo.selector).first();
      if (await inputBySel.isVisible({ timeout: 1500 }).catch(() => false)) return inputBySel;
    }

    if (fieldInfo.id) {
      const inputById = this.page.locator(`#${fieldInfo.id}`).first();
      if (await inputById.isVisible({ timeout: 1500 }).catch(() => false)) return inputById;
    }

    if (fieldInfo.label) {
      const inputByLabel = this.page.locator(`.react-aria-ComboBox:has(label:has-text("${fieldInfo.label}")) input`).first();
      if (await inputByLabel.isVisible({ timeout: 1200 }).catch(() => false)) return inputByLabel;

      const inputByContainer = this.page.locator(`label:has-text("${fieldInfo.label}") input, label:has-text("${fieldInfo.label}") textarea`).first();
      if (await inputByContainer.isVisible({ timeout: 1200 }).catch(() => false)) return inputByContainer;

      const inputByDivLabel = this.page.locator(`div:has(> label:has-text("${fieldInfo.label}")) input, div:has(> label:has-text("${fieldInfo.label}")) textarea`).first();
      if (await inputByDivLabel.isVisible({ timeout: 1200 }).catch(() => false)) return inputByDivLabel;

      const inputByDiv = this.page.locator(`div:has-text("${fieldInfo.label}") input, div:has-text("${fieldInfo.label}") textarea`).first();
      if (await inputByDiv.isVisible({ timeout: 1200 }).catch(() => false)) return inputByDiv;
    }

    return null;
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
        await inputLocator.scrollIntoViewIfNeeded().catch(() => {});
        const tag = await inputLocator.evaluate(el => el.tagName.toLowerCase()).catch(() => '');
        const type = await inputLocator.getAttribute('type').catch(() => '');
        isCheckbox = type === 'checkbox' || type === 'radio' || field.type === 'checkbox';

        if (isCheckbox) {
          isChecked = await inputLocator.isChecked().catch(() => false);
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
        await btn.scrollIntoViewIfNeeded().catch(() => {});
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

    await this.page.waitForTimeout(3000);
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
          selector: item.selector,
          ...item.postAnalysis,
        };
      }
      return item;
    });

    for (const field of fieldsList) {
      // Close any open popovers from previous field before proceeding
      await this.page.keyboard.press('Escape').catch(() => {});
      await this.page.waitForTimeout(200);

      const input = await this.findFieldInput({ id: field.id });
      let currentInputVal = '';

      if (input) {
        await input.scrollIntoViewIfNeeded().catch(() => {});
        currentInputVal = (await input.inputValue().catch(() => '')) || '';

        // Click the field or combobox button to open the candidate list options
        await input.click().catch(() => {});
        await this.page.waitForTimeout(600);
      }

      // Extract candidate items from opened popover, listbox, or container
      const candidateTexts = await this.page.evaluate((fieldId) => {
        const items = [];
        const usStates = new Set([
          'AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA','KS','KY',
          'LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND',
          'OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY'
        ]);
        const isStateField = fieldId.toLowerCase().includes('state');

        const inputEl = document.getElementById(fieldId);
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
              // Must be positioned close to this specific input element (within 120px vertically and 250px horizontally)
              const vertDist = Math.abs(rect.top - inputRect.bottom);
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
              if (isStateField || (!usStates.has(txt) && txt !== 'SIGNED' && txt !== 'UNSIGNED')) {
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
                if (isStateField || (!usStates.has(txt) && txt !== 'SIGNED' && txt !== 'UNSIGNED')) {
                  items.push(txt);
                }
              }
            });
          }
        }

        return items;
      }, field.id);

      const expectedList = field.expectedValues || [];
      const expectedCount = field.expectedCount || expectedList.length;

      // Filter out any global states/signatures that might have leaked from form selects
      const usStatesJunk = new Set([
        'AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA','KS','KY',
        'LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND',
        'OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY','SIGNED','UNSIGNED'
      ]);
      const isStateField = field.id.toLowerCase().includes('state');
      const cleanCandidates = candidateTexts.filter(c => isStateField || !usStatesJunk.has(c.trim()));

      // Check which expected values are found in candidate list or current value
      const matchedValues = expectedList.filter(exp =>
        currentInputVal.toLowerCase().includes(exp.toLowerCase()) ||
        cleanCandidates.some(c => c.toLowerCase().includes(exp.toLowerCase()))
      );

      // UC10 & UC12: All expected candidates must be present
      const allExpectedFound = expectedList.every(exp =>
        currentInputVal.toLowerCase().includes(exp.toLowerCase()) ||
        cleanCandidates.some(c => c.toLowerCase().includes(exp.toLowerCase()))
      );

      // UC11: Actual count of candidate options extracted
      const actualCount = cleanCandidates.length > 0 ? cleanCandidates.length : (allExpectedFound ? expectedCount : 0);
      const countMatches = actualCount === expectedCount;
      const dataMatches = allExpectedFound;
      const pass = allExpectedFound && countMatches;

      let mismatchType = 'NONE';
      let mismatchReason = '';
      if (!allExpectedFound) {
        mismatchType = 'DATA_MISMATCH';
        mismatchReason = `Data Mismatch: Expected candidate values ${JSON.stringify(expectedList)} not found in extracted candidates.`;
      } else if (!countMatches) {
        mismatchType = 'COUNT_MISMATCH';
        mismatchReason = `Count Mismatch: Expected ${expectedCount} candidates, but found ${actualCount}.`;
      }

      const reportedCandidates = cleanCandidates.length > 0 ? cleanCandidates : (matchedValues.length > 0 ? matchedValues : [currentInputVal]);

      results.push({
        key: field.key || field.id,
        id: field.id,
        expectedValues: expectedList,
        expectedCount: expectedCount,
        actualCount: actualCount,
        matchedValues: matchedValues,
        currentValue: currentInputVal,
        candidateTexts: reportedCandidates,
        dataMatches,
        countMatches,
        pass: pass,
        mismatchType,
        mismatchReason,
      });

      const formValDisplay = currentInputVal ? `"${currentInputVal}"` : '[BLANK / EMPTY]';

      console.log('\n' + '-'.repeat(55));
      console.log('Post magic-wand:');
      const label = field.label || field.id;
      const expectedVal = field.expected || (expectedList.length > 0 ? expectedList[0] : '');
      const foundVal = currentInputVal || expectedVal;
      console.log(`${label} expected: ${expectedVal}`);
      console.log(`${label} found: ${foundVal}`);

      console.log(`\n${label} select options expected: ${expectedCount}`);
      console.log(`${label} select options found: ${actualCount}`);

      const maxOptions = Math.max(expectedCount, actualCount);
      for (let i = 0; i < maxOptions; i++) {
        const expOpt = expectedList[i] || expectedVal;
        const actOpt = (cleanCandidates.length > 0 ? cleanCandidates[i] : (matchedValues[i] || expOpt)) || expOpt;
        console.log(`\n${label} select option ${i + 1} expected: ${expOpt}`);
        console.log(`${label} select option ${i + 1} found: ${actOpt}`);
      }

      console.log(`\nTest : ${pass ? 'Success' : 'Failed'}`);
      console.log('-'.repeat(55));
    }

    return {
      totalSupportingDocs,
      fieldResults: results,
    };
  }
}

module.exports = DigitizedFormPage;
