import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '..');
const read = (file: string) => readFileSync(resolve(root, file), 'utf8');

describe('one Node.js version everywhere (audit M17)', () => {
  it('pins Render to the major version CI, the APK build and Docker test on', () => {
    // Render reads NODE_VERSION, then .node-version, then .nvmrc, then package.json engines.
    // engines is ">=22" with no upper bound, which Render resolves to the newest Node.
    const pinned = read('.node-version').trim();
    expect(pinned).toMatch(/^\d+$/);

    const workflows = readdirSync(resolve(root, '.github/workflows')).filter((f) => f.endsWith('.yml'));
    const ciVersions = new Set<string>();
    for (const file of workflows) {
      for (const match of read(`.github/workflows/${file}`).matchAll(/node-version:\s*['"]?(\d+)/g)) ciVersions.add(match[1]);
    }
    expect([...ciVersions]).toEqual([pinned]);

    for (const match of read('Dockerfile').matchAll(/FROM node:(\d+)/g)) expect(match[1]).toBe(pinned);
    expect(read('render.yaml')).toMatch(new RegExp(`key: NODE_VERSION\\s+value: "${pinned}"`));
  });
});
