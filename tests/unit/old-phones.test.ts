import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';

/**
 * The build keeps regular expressions as they are written. An iPhone before iOS 16.4 does not know
 * "(?<=" and "(?<!", and then it cannot start the app at all.
 */
test('no source file has a regular expression that an older phone cannot read', () => {
  const src = path.resolve(import.meta.dirname, '../../src');
  const files = fs.readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
  expect(files.length).toBeGreaterThan(20);
  expect(files.filter((f) => /\(\?<[=!]/.test(fs.readFileSync(path.join(src, f), 'utf8')))).toEqual([]);
});
