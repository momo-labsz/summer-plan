import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The repo is public. No file may name the person who uses the app or state health facts about
 * them. (Product rules like "no fish" are fine.)
 *
 * The public check below holds only words that say nothing by themselves. More specific words
 * (places, conditions, private folder names) are kept in a word list OUTSIDE the repo,
 * ../review/privacy-words.txt, because listing them in a public file would publish them. When that
 * file exists (on the owner's computer), it is checked too; elsewhere (CI) that part is skipped.
 */
const ROOTS = ['src', 'tests', 'docs', 'scripts', 'public', '.github', 'README.md', 'index.html', 'vite.config.ts', 'playwright.config.ts', 'package.json'];
const SELF = path.normalize('tests/unit/privacy.test.ts');
const PERSONAL = /\bmomo\b|allerg/i;
const PRIVATE_LIST = path.resolve('..', 'review', 'privacy-words.txt');

function files(p: string): string[] {
  if (!fs.existsSync(p)) return [];
  if (fs.statSync(p).isFile()) return [p];
  return fs.readdirSync(p).flatMap((f) => files(path.join(p, f)));
}

function repoLines(): { where: string; text: string }[] {
  const out: { where: string; text: string }[] = [];
  for (const f of ROOTS.flatMap(files)) {
    if (path.normalize(f) === SELF || /\.(png|woff2?|ico)$/.test(f)) continue;
    fs.readFileSync(f, 'utf8')
      .split('\n')
      .forEach((line, i) => out.push({ where: `${f}:${i + 1}`, text: line }));
  }
  return out;
}

describe('privacy', () => {
  it('the plan data copy, with its last days (lastDays), is among the lines checked', () => {
    const plan = repoLines().filter((l) => l.where.startsWith(path.normalize('src/data/rotation-weeks.json')));
    expect(plan.some((l) => l.text.includes('"lastDays"'))).toBe(true);
    expect(plan.some((l) => l.text.includes('The next plan is made together after midsommar'))).toBe(true);
  });

  it('no file in the repo names the user or their health', () => {
    const hits = repoLines()
      .filter((l) => PERSONAL.test(l.text))
      .map((l) => `${l.where}: ${l.text.trim().slice(0, 80)}`);
    expect(hits).toEqual([]);
  });

  it.skipIf(!fs.existsSync(PRIVATE_LIST))('no file in the repo contains a word from the private list (outside the repo)', () => {
    const words = fs
      .readFileSync(PRIVATE_LIST, 'utf8')
      .split('\n')
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w && !w.startsWith('#'));
    expect(words.length).toBeGreaterThan(0);
    // A folder on the list ("name/") is also caught when code spells it as a quoted path segment,
    // as in path.join('..', 'name', 'file').
    const segments = words.filter((w) => w.endsWith('/') && w.length > 1).flatMap((w) => [`'${w.slice(0, -1)}'`, `"${w.slice(0, -1)}"`]);
    // Report only where, never which word, so a failing run does not print the word either.
    const hits = repoLines()
      .filter((l) => [...words, ...segments].some((w) => l.text.toLowerCase().includes(w)))
      .map((l) => l.where);
    expect(hits).toEqual([]);
  });
});
