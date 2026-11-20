import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = fileURLToPath(new URL('.', import.meta.url));
const manifest = JSON.parse(await readFile(new URL('./manifest.json', import.meta.url), 'utf8'));
const kits = new Set();
let originals = 0;
const checksum = bytes => createHash('sha256').update(bytes).digest('hex');
const file = relative => {
  const target = resolve(folder, relative);
  assert.ok(target.startsWith(resolve(folder) + sep), 'Path falls outside the library');
  return readFile(target);
};

for (const kit of manifest.kits) {
  assert.ok(!kits.has(kit.id), 'Duplicate kit ID');
  kits.add(kit.id);
  const paths = new Set();
  for (const source of kit.files) {
    const bytes = await file(source.path);
    assert.equal(bytes.byteLength, source.bytes, source.path);
    assert.equal(checksum(bytes), source.sha256, source.path);
    paths.add(source.path);
    originals++;
  }
  for (const path of [kit.licensePath, ...kit.noticePaths]) assert.ok(paths.has(path), path);
  for (const release of kit.sources) {
    assert.equal(new URL(release.tarball).origin, 'https://registry.npmjs.org');
    assert.match(release.integrity, /^sha512-/);
  }
  const runtime = await file(kit.runtimePath);
  assert.equal(checksum(runtime), kit.runtimeSha256, kit.runtimePath);
  assert.ok(runtime.length < 6144);
  const css = runtime.toString('utf8');
  assert.doesNotMatch(css, /@import|url\(|<\/style/i);
  for (const [key, variable] of [['space','space'], ['radius','radius'], ['controlHeight','control-height']]) {
    assert.ok(paths.has(kit.runtimeEvidence[key].path));
    assert.ok(css.includes('--mo-source-' + variable + ': ' + kit.runtimeTokens[key] + ';'));
  }
}
console.log(`Verified ${kits.size} design systems and ${originals} original source and license files.`);
