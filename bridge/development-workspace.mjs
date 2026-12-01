import { createHash } from 'node:crypto';
import { StudioError } from './codex.mjs';
import { withDevelopmentRecord } from './deploy-store.mjs';
import '../dist/artifact-security.js';

const MiB = 1024 * 1024;
const byteLength = value => Buffer.byteLength(value, 'utf8');
const badSource = () => new StudioError(400, 'invalid_project_files', '프로젝트 파일의 이름, 내용과 크기를 확인해 주세요.');
const digest = value => createHash('sha256').update(value).digest('hex');
const allowedDotFiles = new Set(['.env.example', '.gitignore', '.dockerignore']);
const reserved = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const sensitive = /(?:\.(?:pem|key|p12|pfx|jks|keystore|sqlite3?|db|log)|^id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?)$/i;
const credentialFile = /^(?:credentials?|service[-_]?account|client[-_]?secret|auth)\.(?:json|ya?ml|toml|ini|env)$/i;
const excludedDirectories = new Set(['node_modules', '__pycache__']);

// Sources have the same names and bytes on Windows, macOS and Linux.
export function validateDevelopmentFiles(files) {
  if (!files || Array.isArray(files) || ![Object.prototype, null].includes(Object.getPrototypeOf(files))) throw badSource();
  const paths = Object.keys(files);
  if (!paths.length || paths.length > 256) throw badSource();
  const seen = new Map();
  let total = 0;
  for (const path of paths) {
    const parts = path.split('/');
    if (path.length > 220 || parts.length > 16) throw badSource();
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i], isFile = i === parts.length - 1;
      if (!/^[\p{L}\p{N}_ .-]{1,90}$/u.test(part) || /[. ]$|^ /.test(part) || reserved.test(part) ||
          (part.startsWith('.') && !(isFile && allowedDotFiles.has(part))) || part.normalize('NFC') !== part ||
          excludedDirectories.has(part.toLowerCase()) || sensitive.test(part) || credentialFile.test(part)) throw badSource();
      const name = parts.slice(0, i + 1).join('/');
      const key = name.toLowerCase();
      const previous = seen.get(key);
      if (previous && (previous.name !== name || previous.isFile !== isFile)) throw badSource();
      seen.set(key, { name, isFile });
    }
    const value = files[path];
    if (typeof value !== 'string' || value.includes('\0') || byteLength(value) > 1.5 * MiB) throw badSource();
    total += byteLength(value);
    if (total > 4 * MiB) throw badSource();
    const populatedEnvSecret = parts.at(-1) === '.env.example' && value.split(/\r?\n/).some(line => {
      const field = /^\s*(?:export\s+)?([\w]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (!field || !/(?:secret|password|token|api_?key|private_?key)/i.test(field[1])) return false;
      return !/^(?:|""|''|\$\{[A-Z][A-Z0-9_]*\}|<[^<>\r\n]{1,60}>)$/.test(field[2]);
    });
    if (populatedEnvSecret || globalThis.OfficeArtifactSecurity.redact(value) !== value) {
      throw new StudioError(400, 'artifact_credential', '프로젝트 파일에 자격증명이 들어 있습니다. 비밀값을 지운 뒤 다시 저장하세요.');
    }
  }
  return files;
}

function fileDiff(path, before, after) {
  const type = before === undefined ? 'added' : after === undefined ? 'deleted' : 'modified';
  const base = { path, type, before: before === undefined ? null : digest(before), after: after === undefined ? null : digest(after) };
  const oldLines = before === undefined ? [] : before.split('\n');
  const newLines = after === undefined ? [] : after.split('\n');
  let first = 0, lastOld = oldLines.length, lastNew = newLines.length;
  while (first < lastOld && first < lastNew && oldLines[first] === newLines[first]) first++;
  while (lastOld > first && lastNew > first && oldLines[lastOld - 1] === newLines[lastNew - 1]) { lastOld--; lastNew--; }
  const removed = lastOld - first, added = lastNew - first;
  const preview = [];
  let truncated = removed > 12 || added > 12;
  for (const [lines, sign, end] of [[oldLines, '-', lastOld], [newLines, '+', lastNew]]) {
    for (let i = first; i < Math.min(end, first + 12); i++) {
      preview.push(sign + lines[i].slice(0, 240));
      if (lines[i].length > 240) truncated = true;
    }
  }
  return { ...base, line: first + 1, removed, added, preview: preview.join('\n'), truncated };
}

function materialize(revisions, version) {
  if (!Number.isInteger(version) || version < 0 || version > revisions.length) {
    throw new StudioError(404, 'development_version', '요청한 프로젝트 버전을 찾을 수 없습니다.');
  }
  const files = Object.create(null);
  for (const revision of revisions.slice(0, version)) {
    for (const [path, value] of Object.entries(revision.changes)) {
      if (value === null) delete files[path];
      else files[path] = value;
    }
  }
  return files;
}

export function withDevelopmentWorkspace(folder, owner, projectId, operation) {
  return withDevelopmentRecord(folder, owner, projectId, async (previous, save) => {
    let record = previous ?? { schema: 1, state: null, revisions: [] };
    if (record.schema !== 1 || !Array.isArray(record.revisions)) throw new StudioError(409, 'workspace_schema', '이 프로젝트 기록을 읽으려면 실행기를 업데이트하세요.');
    let dirty = false;
    function stage(next) {
      if (byteLength(JSON.stringify(next)) > 24 * MiB) throw new StudioError(413, 'workspace_quota', '프로젝트 기록의 저장 한도(24MiB)에 도달했습니다.');
      record = next;
      dirty = true;
    }
    async function flush() {
      if (!dirty) return;
      await save(record);
      dirty = false;
    }
    const ws = {
      get head() { return record.revisions.length; },
      get state() { return structuredClone(record.state); },
      get history() { return structuredClone(record.revisions.map(({ changes, ...entry }) => entry)); },
      read(version = ws.head) { return materialize(record.revisions, version); },
      async saveState(state) {
        stage({ ...record, state: structuredClone(state) });
        await flush();
      },
      async commit(files, metadata = {}, expectedVersion = ws.head) {
        if (expectedVersion !== ws.head) throw new StudioError(409, 'workspace_conflict', '다른 변경 사항이 먼저 저장되었습니다. 최신 버전을 확인해 주세요.');
        validateDevelopmentFiles(files);
        const current = ws.read(), changes = Object.create(null), diff = [];
        const paths = new Set([...Object.keys(current), ...Object.keys(files)]);
        for (const path of [...paths].sort()) {
          const before = current[path], after = Object.hasOwn(files, path) ? files[path] : undefined;
          if (before === after) continue;
          diff.push(fileDiff(path, before, after));
          changes[path] = after ?? null;
        }
        if (!diff.length) return { version: ws.head, diff: [] };
        const entry = { version: ws.head + 1, createdAt: new Date().toISOString(), metadata: structuredClone(metadata), diff };
        stage({ ...record, revisions: [...record.revisions, { ...entry, changes }] });
        return structuredClone(entry);
      },
      async patch(edits, metadata, expectedVersion = ws.head) {
        const files = ws.read();
        for (const [path, value] of Object.entries(edits)) {
          if (value === null) delete files[path];
          else files[path] = value;
        }
        return ws.commit(files, metadata, expectedVersion);
      }
    };
    // Write the new head together with its workflow checkpoint. If a coder
    // call fails between staging files and saving state, retry sees the last
    // consistent pair. A files-only callback commits on successful return.
    const result = await operation(ws);
    await flush();
    return result;
  });
}

export function deleteDevelopmentWorkspace(folder, owner, projectId) {
  return withDevelopmentRecord(folder, owner, projectId, (_record, save) => save(null));
}
