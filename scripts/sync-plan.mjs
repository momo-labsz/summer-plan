// Copies the plan's data (rotation-weeks.json, made by the private plan's tools) into the app.
// Only this one file is copied; nothing else from the private folder. The committed copy is what the
// app and CI use, so this script is only run on the owner's computer, after the plan changes.
// Where the source lives is kept out of this public repo: the git-ignored file .plan-source (one
// line, the path to rotation-weeks.json, relative to the app folder) says it.
// Usage: npm run sync-plan
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const pointer = path.resolve('.plan-source');
const target = path.resolve('src', 'data', 'rotation-weeks.json');

if (!fs.existsSync(pointer)) {
  console.log('No .plan-source file on this computer; the committed copy stays as it is.');
  process.exit(0);
}
const source = path.resolve(fs.readFileSync(pointer, 'utf8').trim());
if (!fs.existsSync(source)) {
  console.error('.plan-source names a file that does not exist. Nothing copied.');
  process.exit(1);
}
const text = fs.readFileSync(source, 'utf8');
const data = JSON.parse(text);
// The app reads format 4.1: 5 gym days, cooking on Sunday and Wednesday, and a first shop for any weekend.
if (data.format !== 'summer-plan/rotation-weeks' || data.version !== 4.1) {
  console.error(`Unexpected plan data: format ${data.format}, version ${data.version}. Nothing copied.`);
  process.exit(1);
}
fs.writeFileSync(target, text);
const sha = crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
console.log(`Copied rotation-weeks.json (version ${data.version}, sha256 ${sha}). Run the privacy tests: npx vitest run tests/unit/privacy.test.ts`);
