import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The repo is public. No file may name the person who uses the app or state health facts about
 * them. (Product rules like "no fish" are fine.)
 */
const ROOTS = ['src', 'tests', 'docs', 'scripts', 'public', '.github', 'README.md', 'index.html', 'vite.config.ts', 'playwright.config.ts', 'package.json'];
const SELF = path.normalize('tests/unit/privacy.test.ts');
const PERSONAL = /\bmomo\b|allerg/i;

function files(p: string): string[] {
  if (!fs.existsSync(p)) return [];
  if (fs.statSync(p).isFile()) return [p];
  return fs.readdirSync(p).flatMap((f) => files(path.join(p, f)));
}

describe('privacy', () => {
  it('no file in the repo names the user or their health', () => {
    const hits: string[] = [];
    for (const f of ROOTS.flatMap(files)) {
      if (path.normalize(f) === SELF || /\.(png|woff2?|ico)$/.test(f)) continue;
      fs.readFileSync(f, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (PERSONAL.test(line)) hits.push(`${f}:${i + 1}: ${line.trim().slice(0, 80)}`);
        });
    }
    expect(hits).toEqual([]);
  });
});
