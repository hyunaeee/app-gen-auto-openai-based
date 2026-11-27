// Runs every browser scenario in tests/*.cjs with the installed Edge and reports each result.
// Usage: npm run test:browser            (all scenarios)
//        npm run test:browser -- design  (only files whose name contains "design")
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = dirname(fileURLToPath(import.meta.url));
const filter = process.argv[2] || '';
// browser-flow.cjs needs the local studio and launcher running; see the header of that file.
const scenarios = readdirSync(folder).filter(name => name.endsWith('.cjs') && name !== 'browser-flow.cjs' && name.includes(filter)).sort();
const failed = [];
for (const name of scenarios) {
  const started = Date.now();
  const result = spawnSync(process.execPath, [join(folder, name)], { encoding: 'utf8', timeout: 300000 });
  const ok = result.status === 0;
  if (!ok) failed.push(name);
  console.log((ok ? '✔ ' : '✖ ') + name + ' (' + ((Date.now() - started) / 1000).toFixed(1) + 's)');
  if (!ok) console.log((result.stdout + result.stderr).trim().split('\n').slice(0, 12).join('\n'));
}
console.log('\nbrowser scenarios ' + scenarios.length + ' · pass ' + (scenarios.length - failed.length) + ' · fail ' + failed.length);
process.exitCode = failed.length ? 1 : 0;
