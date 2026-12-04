const readline = require('readline');

function askTerminal(questionText) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(questionText, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function promptPatientSelection(availablePatients) {
  console.log('\n============================================================');
  console.log('  Select Patient to Run (Pre + Post Analysis)');
  console.log('============================================================');
  availablePatients.forEach((p, idx) => {
    console.log(`  ${idx + 1}. ${p.patientName} (${p.fileName})`);
  });
  console.log(`  ${availablePatients.length + 1}. All Patients`);
  console.log('============================================================');

  const input = await askTerminal('\nEnter option number or patient name (e.g. 1, maddie, casey): ');
  if (!input) {
    console.error('[ERROR] No patient selected. Exiting.');
    process.exit(1);
  }
  return input;
}

async function promptLiveSelection(title, items, allowAll = false) {
  console.log('\n============================================================');
  console.log(`  ${title}`);
  console.log('============================================================');
  items.forEach((item, idx) => {
    console.log(`  ${idx + 1}. ${item}`);
  });
  if (allowAll) {
    console.log(`  ${items.length + 1}. All (${items.length} items)`);
  }
  console.log('============================================================');

  const answer = await askTerminal('\nEnter option number or name: ');
  if (!answer) {
    console.error('[ERROR] No selection provided. Exiting.');
    process.exit(1);
  }

  const lower = answer.toLowerCase();
  if (allowAll && (lower === 'all' || Number(answer) === items.length + 1)) {
    return items;
  }

  const num = Number(answer);
  if (Number.isInteger(num) && num >= 1 && num <= items.length) {
    return [items[num - 1]];
  }

  const matched = items.find(i => i.toLowerCase() === lower || i.toLowerCase().includes(lower));
  if (!matched) {
    throw new Error(`Selection "${answer}" not found. Available: ${items.join(', ')}`);
  }
  return [matched];
}

async function promptAnalysisMode(patientName) {
  console.log('\n============================================================');
  console.log(`  Select Analysis Mode for "${patientName}"`);
  console.log('============================================================');
  console.log('  1. Pre-Analysis Only');
  console.log('  2. Post-Analysis Only (Magic Pen)  [~6-7 mins]');
  console.log('  3. Both (Pre-Analysis + Post-Analysis)  [~6-7 mins]');
  console.log('------------------------------------------------------------');
  console.log('  Note: Post-Analysis may take 6 to 7 minutes to complete');
  console.log('        depending on the number of fields and sections.');
  console.log('============================================================');

  const answer = (await askTerminal('\nEnter option [1, 2, or 3] (default 3): ')).toLowerCase();
  if (answer === '1' || answer === 'pre') return 'pre';
  if (answer === '2' || answer === 'post') return 'post';
  return 'both';
}

module.exports = {
  askTerminal,
  promptPatientSelection,
  promptLiveSelection,
  promptAnalysisMode,
};
