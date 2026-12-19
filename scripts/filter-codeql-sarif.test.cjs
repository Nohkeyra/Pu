const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { filterSarif, isExcluded } = require('./filter-codeql-sarif.cjs');

const result = (uri, ruleId = 'java/test') => ({
  ruleId,
  locations: [{ physicalLocation: { artifactLocation: { uri } } }],
});

test('keeps app code and drops plugin and generated code', () => {
  const log = {
    version: '2.1.0',
    runs: [{
      tool: { driver: { name: 'CodeQL' } },
      results: [
        result('android/app/src/main/java/com/wawasanpakusop/app/widget/PricingInputActivity.java'),
        result('node_modules/@capgo/capacitor-native-biometric/android/src/main/java/ee/forgr/biometric/NativeBiometric.java'),
        result('android/app/build/generated/source/buildConfig/debug/com/wawasanpakusop/app/BuildConfig.java'),
        result('file://node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/Bridge.java'),
      ],
    }],
  };
  const { log: out, dropped } = filterSarif(log);
  assert.equal(dropped, 3);
  assert.equal(out.runs[0].results.length, 1);
  assert.match(out.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri, /PricingInputActivity/);
  assert.equal(out.runs[0].tool.driver.name, 'CodeQL');
  // The input is not mutated.
  assert.equal(log.runs[0].results.length, 4);
});

test('a result without a location is kept, never silently dropped', () => {
  const { log: out, dropped } = filterSarif({ runs: [{ results: [{ ruleId: 'x' }] }] });
  assert.equal(dropped, 0);
  assert.equal(out.runs[0].results.length, 1);
});

test('path rules do not drop app files that only mention node_modules or build', () => {
  assert.equal(isExcluded('android/app/src/main/java/com/x/NodeModulesHelper.java'), false);
  assert.equal(isExcluded('android/app/src/main/java/com/x/build/Thing.java'), false);
  assert.equal(isExcluded('node_modules/capacitor-native-biometric/android/X.java'), true);
});

test('CLI writes filtered files and fails when no SARIF is found', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sarif-'));
  const input = path.join(dir, 'in');
  const output = path.join(dir, 'out');
  fs.mkdirSync(input);
  const script = path.join(__dirname, 'filter-codeql-sarif.cjs');
  const empty = spawnSync(process.execPath, [script, input, output], { encoding: 'utf8' });
  assert.equal(empty.status, 1);

  fs.writeFileSync(path.join(input, 'java.sarif'), JSON.stringify({ runs: [{ results: [result('node_modules/a/B.java'), result('android/app/C.java')] }] }));
  const run = spawnSync(process.execPath, [script, input, output], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const written = JSON.parse(fs.readFileSync(path.join(output, 'java.sarif'), 'utf8'));
  assert.equal(written.runs[0].results.length, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});
