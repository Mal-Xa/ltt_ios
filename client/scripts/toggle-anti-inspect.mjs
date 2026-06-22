import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const mode = process.argv[2];

if (!['enable', 'disable'].includes(mode)) {
  console.error('Usage: node scripts/toggle-anti-inspect.mjs <enable|disable>');
  process.exit(1);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.resolve(__dirname, '../.env');
const envKey = 'VITE_ANTI_INSPECT';
const envValue = mode === 'enable' ? 'true' : 'false';

let contents = '';
try {
  contents = readFileSync(envPath, 'utf8');
} catch (error) {
  console.error(`Unable to read ${envPath}:`, error.message);
  process.exit(1);
}

const newline = contents.includes('\r\n') ? '\r\n' : '\n';
const lines = contents.split(/\r?\n/);
const nextEntry = `${envKey}=${envValue}`;
const existingIndex = lines.findIndex((line) => line.startsWith(`${envKey}=`));

if (existingIndex >= 0) {
  lines[existingIndex] = nextEntry;
} else {
  if (lines.length > 0 && lines[lines.length - 1] !== '') {
    lines.push('');
  }
  lines.push(nextEntry);
}

writeFileSync(envPath, `${lines.join(newline).replace(/\r?\n*$/, '')}${newline}`, 'utf8');

console.log(`Anti-inspect ${mode}d. ${envKey}=${envValue}`);
