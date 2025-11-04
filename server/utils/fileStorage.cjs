const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..', '..');

const sanitizeFileName = (name) => {
  return String(name || '').replace(/[^a-z0-9_\-\.]/gi, '_').slice(0, 200);
};

const ensureDirectory = (dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
};

const saveJsonToFile = (dir, filename, data) => {
  const sanitizedDir = sanitizeFileName(dir || 'misc');
  const sanitizedFilename = sanitizeFileName(filename || `data_${Date.now()}.json`);
  const fullPath = path.join(repoRoot, 'raw_data', sanitizedDir);

  ensureDirectory(fullPath);
  const outPath = path.join(fullPath, sanitizedFilename);

  try {
    fs.writeFileSync(outPath, JSON.stringify(data, null, 2));
    console.log(`💾 Saved raw data to ${path.join('raw_data', sanitizedDir, sanitizedFilename)}`);
  } catch (e) {
    console.error(`❌ Failed to save raw data to ${outPath}:`, e && e.message ? e.message : e);
  }
};

module.exports = {
  repoRoot,
  sanitizeFileName,
  saveJsonToFile,
};
