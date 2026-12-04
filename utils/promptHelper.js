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

module.exports = {
  askTerminal,
  promptPatientSelection,
  promptLiveSelection,
};
