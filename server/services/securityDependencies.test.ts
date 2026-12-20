import { expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const runtimeRequire = createRequire(import.meta.url);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

it('preserves the CJS v4 API used by Google HTTP clients and native project tooling', () => {
  // Every installed package that still declares uuid must get the overridden CJS API.
  // Read from the lockfile so a consumer that drops uuid (xcode 4 via @capacitor/cli
  // 8.7, current gaxios) is not required to load it; the xcode check below still runs.
  const lock = runtimeRequire(path.join(repoRoot, 'package-lock.json')) as {
    packages: Record<string, { dependencies?: Record<string, string> }>;
  };
  const consumers = Object.entries(lock.packages)
    .filter(([key, meta]) => key.startsWith('node_modules/') && meta.dependencies?.uuid)
    .map(([key]) => key);
  for (const consumerDir of consumers) {
    const consumerRequire = createRequire(path.join(repoRoot, consumerDir, 'package.json'));
    const uuid = consumerRequire('uuid');
    expect(uuid.validate(uuid.v4()), consumerDir).toBe(true);
  }
  const project = runtimeRequire('xcode').project('/tmp/unused-audit-fixture.pbxproj');
  project.hash = { project: { objects: {} } };
  expect(project.generateUuid()).toMatch(/^[A-F0-9]{24}$/);
});

it('preserves scoped glob cleanup for the Google SDK rimraf caller', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'wawasan-glob-check-'));
  try {
    await mkdir(path.join(directory, 'nested'));
    await writeFile(path.join(directory, 'nested', 'remove.tmp'), 'fixture');
    await writeFile(path.join(directory, 'nested', 'keep.txt'), 'fixture');
    const googleRequire = createRequire(runtimeRequire.resolve('googleapis-common'));
    const { rimraf } = googleRequire('rimraf');
    await rimraf(path.join(directory, '**', '*.tmp'), { glob: true });
    expect(await readdir(path.join(directory, 'nested'))).toEqual(['keep.txt']);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
