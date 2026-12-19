#!/usr/bin/env node
/**
 * Drops CodeQL results whose primary location is third-party or generated code,
 * so the Code scanning list shows only this app's own Java/Kotlin.
 *
 * Why: the java-kotlin analysis is a manual Gradle build, and CodeQL analyses
 * every file that build compiles, including each Capacitor plugin under
 * node_modules/. `paths-ignore` does not filter compiled languages. The full,
 * unfiltered SARIF is still kept as a workflow artifact, and the plugin
 * findings are triaged in docs/security/codeql-third-party.md.
 *
 * Usage: node scripts/filter-codeql-sarif.cjs <input-dir> <output-dir>
 */
const fs = require('fs');
const path = require('path');

const EXCLUDED = [
  /^node_modules\//,
  /(^|\/)build\/generated\//,
  /(^|\/)build\/intermediates\//,
];

function resultUri(result) {
  const loc = result && Array.isArray(result.locations) ? result.locations[0] : undefined;
  const uri = loc && loc.physicalLocation && loc.physicalLocation.artifactLocation
    ? loc.physicalLocation.artifactLocation.uri
    : undefined;
  return typeof uri === 'string' ? uri.replace(/^file:\/\//, '').replace(/^\.?\//, '') : '';
}

function isExcluded(uri) {
  return EXCLUDED.some((pattern) => pattern.test(uri));
}

/** Returns a copy of the SARIF log without excluded results, plus how many were dropped. */
function filterSarif(log) {
  let dropped = 0;
  const runs = (log.runs || []).map((run) => {
    const results = (run.results || []).filter((result) => {
      const keep = !isExcluded(resultUri(result));
      if (!keep) dropped += 1;
      return keep;
    });
    return { ...run, results };
  });
  return { log: { ...log, runs }, dropped };
}

function main(inputDir, outputDir) {
  if (!inputDir || !outputDir) {
    console.error('Usage: node scripts/filter-codeql-sarif.cjs <input-dir> <output-dir>');
    process.exit(2);
  }
  const files = fs.readdirSync(inputDir).filter((name) => name.endsWith('.sarif'));
  if (files.length === 0) {
    console.error(`No .sarif files in ${inputDir}`);
    process.exit(1);
  }
  fs.mkdirSync(outputDir, { recursive: true });
  for (const name of files) {
    const log = JSON.parse(fs.readFileSync(path.join(inputDir, name), 'utf8'));
    const { log: filtered, dropped } = filterSarif(log);
    const kept = filtered.runs.reduce((sum, run) => sum + run.results.length, 0);
    fs.writeFileSync(path.join(outputDir, name), JSON.stringify(filtered));
    console.log(`${name}: kept ${kept} result(s), dropped ${dropped} from third-party or generated code`);
  }
}

if (require.main === module) {
  main(process.argv[2], process.argv[3]);
}

module.exports = { filterSarif, isExcluded, resultUri };
