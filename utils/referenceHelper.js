const fs = require('fs');
const path = require('path');

const DEFAULT_PIPELINE = [
  'maddie_johnson_reference.json',
  'casey_fossum_reference.json',
];

const DEFAULT_SECTIONS = [
  { id: 'section-patient-information', name: 'Patient Information' },
  { id: 'section-ordering-physician', name: 'Ordering Physician Information' },
  { id: 'section-primary-insurance', name: 'Primary Insurance Information' },
  { id: 'section-secondary-insurance', name: 'Secondary Insurance Information' },
  { id: 'section-bill-to-patient', name: 'Bill to Patient' },
  { id: 'section-current-cancer-diagnosis', name: 'Current Cancer Diagnosis' },
  { id: 'section-testing-options', name: 'Testing Options' },
  { id: 'section-ancestry', name: 'Ancestry' },
  { id: 'section-history', name: 'History' },
  { id: 'section-authorization-and-consent', name: 'Authorization and Consent Information' },
  { id: 'section-pathology-information', name: 'Pathology Information' },
];

function slugifyName(name) {
  return String(name || 'patient')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function collectReferenceFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  let results = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results = results.concat(collectReferenceFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('_reference.json')) {
      results.push({ fileName: entry.name, filePath: fullPath });
    }
  }
  return results;
}

function getAvailablePatients(dataDir, txtReportDir, htmlReportDir) {
  const files = collectReferenceFiles(dataDir).sort((a, b) => {
    const ia = DEFAULT_PIPELINE.indexOf(a.fileName);
    const ib = DEFAULT_PIPELINE.indexOf(b.fileName);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.fileName.localeCompare(b.fileName);
  });

  return files.map(({ fileName, filePath }) => {
    let patientName = fileName.replace(/_reference\.json$/i, '').replace(/_/g, ' ');
    let folderName = 'North Valley Medical Center';
    let subfolder = '';
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      if (parsed.patient) patientName = parsed.patient;
      if (parsed.folder) folderName = parsed.folder;
      if (parsed.subfolder) subfolder = parsed.subfolder;
    } catch (_) {}

    const folderSlugParts = [folderName, ...String(subfolder || '').split(/\s*[>/]\s*/).filter(Boolean)].map(slugifyName);
    return {
      fileName,
      filePath,
      patientName,
      folderName,
      subfolder,
      reportPath: path.join(txtReportDir, ...folderSlugParts, fileName.replace(/(_reference)?\.json$/i, '_report.txt')),
      htmlReportPath: path.join(htmlReportDir, ...folderSlugParts, fileName.replace(/(_reference)?\.json$/i, '_report.html')),
    };
  });
}

function resolvePatientList(arg, availablePatients) {
  if (!arg || arg.trim().toLowerCase() === 'all') {
    return availablePatients;
  }

  const raw = arg.trim();
  const lower = raw.toLowerCase();
  const normalized = lower.replace(/\s+/g, '_');

  const num = Number(raw);
  if (Number.isInteger(num) && num >= 1 && num <= availablePatients.length) {
    return [availablePatients[num - 1]];
  }
  if (Number.isInteger(num) && num === availablePatients.length + 1) {
    return availablePatients;
  }

  const matched = availablePatients.find(p =>
    p.fileName.toLowerCase() === lower ||
    p.fileName.toLowerCase() === `${normalized}_reference.json` ||
    p.patientName.toLowerCase() === lower ||
    p.patientName.toLowerCase().includes(lower) ||
    p.fileName.toLowerCase().includes(normalized)
  );

  if (!matched) {
    throw new Error(`Patient/reference not found for "${raw}". Available: ${availablePatients.map(p => p.patientName).join(', ')}`);
  }

  return [matched];
}

function findMatchingReference(availablePatients, folderName, subfolderParts, patientName) {
  const target = patientName.toLowerCase();
  const subJoined = subfolderParts.join(' / ').toLowerCase();
  return availablePatients.find(p => {
    try {
      const ref = JSON.parse(fs.readFileSync(p.filePath, 'utf-8'));
      const refFolder = (ref.folder || 'North Valley Medical Center').toLowerCase();
      const refPatient = (ref.patient || p.patientName || '').toLowerCase();
      const subMatch = subfolderParts.length === 0 || !ref.subfolder || ref.subfolder.toLowerCase() === subJoined;
      return refFolder === folderName.toLowerCase() && subMatch && (refPatient === target || refPatient.includes(target) || target.includes(refPatient));
    } catch (_) {
      return false;
    }
  });
}

function saveDraftReference(dataDir, folderPathParts, patientName, sections, preFields, postFields = []) {
  const folderSlugParts = folderPathParts.map(slugifyName);
  const patientSlug = slugifyName(patientName);
  const generatedRefDir = path.join(dataDir, ...folderSlugParts);
  const generatedRefPath = path.join(generatedRefDir, `${patientSlug}_reference.json`);

  const postById = new Map(postFields.map(f => [f.id, f.postAnalysis]));
  const mergedFields = preFields.map(f => {
    const postObj = postById.get(f.id);
    return postObj ? { ...f, postAnalysis: postObj } : f;
  });

  const subfolderParts = folderPathParts.slice(1);
  const generatedRef = {
    patient: patientName,
    document: patientName,
    folder: folderPathParts[0],
    ...(subfolderParts.length > 0 ? { subfolder: subfolderParts.join(' / ') } : {}),
    application: { url: 'https://demo-docknow.onymos.net/' },
    sections: sections.map(s => ({ id: s.id, name: s.name })),
    preAnalysis: {
      fields: mergedFields,
    },
  };

  fs.mkdirSync(generatedRefDir, { recursive: true });
  fs.writeFileSync(generatedRefPath, JSON.stringify(generatedRef, null, 2), 'utf-8');
  return generatedRefPath;
}

module.exports = {
  DEFAULT_PIPELINE,
  DEFAULT_SECTIONS,
  slugifyName,
  collectReferenceFiles,
  getAvailablePatients,
  resolvePatientList,
  findMatchingReference,
  saveDraftReference,
};
