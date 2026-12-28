// Prints one version's section of CHANGELOG.md, for the Release workflow:
//   node scripts/release-notes.mjs 1.0.0
import { readFileSync } from 'node:fs';

const version = process.argv[2];
const lines = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8').split(/\r?\n/);
const start = lines.indexOf(`## ${version}`);
const next = lines.findIndex((line, i) => i > start && line.startsWith('## '));
const notes =
  start < 0
    ? ''
    : lines
        .slice(start + 1, next < 0 ? undefined : next)
        .join('\n')
        .trim();
if (!notes) {
  console.error(`CHANGELOG.md has no notes under "## ${version}"`);
  process.exit(1);
}
console.log(notes);
