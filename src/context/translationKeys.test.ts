import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Audit M21: t('some_key') returns the key itself when the key is missing, so a
// `|| 'Fallback'` never runs and the admin sees "send_invoice" on a button.
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|jsx?)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

describe('translation keys', () => {
  it('defines every key the app looks up on its own', () => {
    const dictionary = readFileSync('src/context/LanguageContext.tsx', 'utf8');
    const keys = new Set([...dictionary.matchAll(/^\s+([a-z0-9_]+):\s*\{\s*en:/gm)].map((m) => m[1]));
    const missing: string[] = [];
    for (const file of sourceFiles('src')) {
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(/\bt\(\s*'([a-z0-9]+(?:_[a-z0-9]+)*)'\s*\)/g)) {
        if (!keys.has(match[1])) missing.push(`${match[1]} (${file})`);
      }
    }
    expect(missing).toEqual([]);
  });
});
