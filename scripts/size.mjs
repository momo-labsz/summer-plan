// Prints the gzipped size of the built JavaScript and fails above the 100 kB budget.
// Usage: npm run build && npm run size
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const LIMIT = 100 * 1024;
const dir = 'dist';
const files = [];
const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : files.push(p); } };
walk(dir);
let total = 0;
for (const f of files.filter((f) => f.endsWith('.js'))) {
  const gz = zlib.gzipSync(fs.readFileSync(f), { level: 9 }).length;
  total += gz;
  console.log(`${(gz / 1024).toFixed(1).padStart(7)} kB  ${path.relative(dir, f)}`);
}
console.log(`${(total / 1024).toFixed(1).padStart(7)} kB  total JS gzipped (budget ${LIMIT / 1024} kB)`);
if (total > LIMIT) { console.error('Over the JS budget.'); process.exit(1); }
