const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = name => fs.readFileSync(path.join(__dirname, '../.github/workflows', name), 'utf8');
const release = read('build-apk.yml');

/** The text of one job: from its name to the next job. */
function job(workflow, name) {
  const lines = workflow.split(/\r?\n/);
  const start = lines.indexOf(`  ${name}:`);
  assert.ok(start >= 0, `Job ${name} is missing`);
  const next = lines.findIndex((line, i) => i > start && /^ {2}[\w-]+:/.test(line));
  return lines.slice(start, next < 0 ? undefined : next).filter(line => !line.trimStart().startsWith('#')).join('\n');
}

test('nothing is published unless the build, the quality checks and every browser part passed', () => {
  const publish = job(release, 'publish');
  assert.match(publish, /needs: \[prepare, build, quality, browser\]/);
  const condition = publish.match(/if: >-\n([\s\S]*?)\n {4}\S/)[1];
  assert.doesNotMatch(condition, /always\(\)|failure\(\)|cancelled\(\)|needs\.\w+\.result ?!=/);
  assert.match(condition, /success\(\)/);
  for (const gate of ['build', 'quality', 'browser']) assert.ok(condition.includes(`&& needs.${gate}.result == 'success'`), gate);
  for (const gate of ['build', 'quality', 'browser']) assert.doesNotMatch(job(release, gate), /continue-on-error/, gate);
});

test('the release gates test the prepared commit', () => {
  for (const gate of ['build', 'quality', 'browser']) {
    const text = job(release, gate);
    assert.match(text, /EXPECTED_SHA: \$\{\{ needs\.prepare\.outputs\.release_sha \}\}/, gate);
    assert.ok(text.indexOf('Verify prepared commit before setup') < text.indexOf('npm ci'), gate);
  }
});

for (const [file, name, runs] of [['build-apk.yml', 'browser', 1], ['app-integrity-qa.yml', 'browser', 2]]) {
  test(`${file}: the browser parts add up to the whole suite`, () => {
    const text = job(read(file), name);
    const parts = text.match(/shard: \[([\d, ]+)\]/)[1].split(',').map(Number);
    assert.deepEqual(parts, parts.map((_, i) => i + 1));
    assert.doesNotMatch(text, /exclude:|include:/);
    const commands = text.match(/npx playwright test .*/g);
    assert.equal(commands.length, runs);
    for (const command of commands) assert.ok(command.endsWith('--shard=${{ matrix.shard }}/${{ strategy.job-total }}'), command);
    assert.doesNotMatch(commands.at(-1), /\.spec\.ts|specs|--grep/);
  });
}

test('every check of ci.yml is also made on the commit that is released, because ci.yml skips main', () => {
  const ci = read('ci.yml');
  assert.match(ci, /push:\n {4}branches: \[develop\]/);
  const quality = job(release, 'quality');
  const checks = [...ci.matchAll(/- run: (npm (?:run|test|audit) .*)/g)]
    .map(match => match[1].replace(/ --(?:if-present|coverage)\b/g, ''))
    // The release builds the app in its own job, for the APK.
    .filter(command => command !== 'npm run build');
  assert.ok(checks.length >= 8, 'The checks of ci.yml were not found');
  for (const check of checks) assert.ok(quality.includes(check), `The release does not run: ${check}`);
  assert.match(job(release, 'build'), /npm run build\n/);
});
