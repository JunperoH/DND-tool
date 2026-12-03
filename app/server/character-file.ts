import { closeSync, existsSync, fsyncSync, lstatSync, mkdtempSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

function missing(error: unknown) {
  return (error as NodeJS.ErrnoException).code === 'ENOENT';
}

function ignoreMissing(operation: () => void) {
  try { operation(); } catch (error) { if (!missing(error)) throw error; }
}

function locked(path: string) {
  return new Error(`Character database is locked: ${path}. Close the other process using this database and try again.`);
}

function processMayBeRunning(pid: unknown) {
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0 || pid > 0x7fffffff) return true;
  try { process.kill(pid, 0); return true; }
  catch (error) { return (error as NodeJS.ErrnoException).code !== 'ESRCH'; }
}

function lockType(path: string) {
  try { return lstatSync(path); } catch (error) { if (!missing(error)) throw error; }
}

function releaseDirectory(path: string, marker?: string) {
  // A contender may already have removed the old directory and installed its own.
  // The old marker has a unique name and the new directory is never empty.
  if (marker) {
    try { unlinkSync(join(path, marker)); }
    catch (error) {
      if (!['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
    }
  }
  try { rmdirSync(path); }
  catch (error) {
    if (!['ENOENT', 'ENOTDIR', 'ENOTEMPTY', 'EEXIST'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
  }
}

function recoverDirectoryLock(path: string) {
  let owners: string[];
  try { owners = readdirSync(path); }
  catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) return;
    throw error;
  }
  if (!owners.length) { releaseDirectory(path); return; }
  const [owner] = owners;
  const match = /^(\d+)-[a-f0-9-]{36}$/.exec(owner);
  if (owners.length !== 1 || !match || processMayBeRunning(Number(match[1]))) throw locked(path);
  releaseDirectory(path, owner);
}

function acquireDirectoryLock(path: string): () => void {
  const pending = mkdtempSync(`${path}.pending-`);
  const marker = `${process.pid}-${randomUUID()}`;
  try {
    writeFileSync(join(pending, marker), '');
    for (let attempt = 0; attempt < 8; attempt++) {
      const current = lockType(path);
      if (current && !current.isDirectory()) throw locked(path);
      try {
        // Install the directory and its owner together so readers never see a partially written owner.
        renameSync(pending, path);
        return () => releaseDirectory(path, marker);
      } catch (error) {
        const occupied = lockType(path);
        if (!occupied) {
          if (!['ENOENT', 'EEXIST', 'EPERM', 'EACCES', 'ENOTEMPTY'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
          continue;
        }
        if (!occupied.isDirectory()) throw locked(path);
        recoverDirectoryLock(path);
      }
    }
    throw locked(path);
  } finally {
    if (existsSync(pending)) releaseDirectory(pending, marker);
  }
}

function readLockOwner(path: string): {pid?: unknown; token?: unknown} | undefined {
  try { return JSON.parse(readFileSync(path, 'utf8')) ?? undefined; }
  catch (error) {
    if (missing(error) || error instanceof SyntaxError) return undefined;
    throw error;
  }
}

function recoverCharacterLock(path: string) {
  const releaseUpgrade = acquireDirectoryLock(`${path}.upgrade`);
  try {
    const current = lockType(path);
    if (!current) return;
    if (current.isDirectory()) { recoverDirectoryLock(path); return; }
    if (!current.isFile() || processMayBeRunning(readLockOwner(path)?.pid)) throw locked(path);
    ignoreMissing(() => unlinkSync(path));
  } finally { releaseUpgrade(); }
}

function openCharacterLock(path: string) {
  const token = randomUUID();
  for (let attempt = 0; attempt < 8; attempt++) {
    let fd: number;
    try {
      // Keep the same exclusive create and owner format as older Windows versions.
      fd = openSync(path, 'wx');
    } catch (error) {
      if (!['EEXIST', 'EPERM', 'EACCES', 'EISDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
      if (lockType(path)) recoverCharacterLock(path);
      else if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      continue;
    }
    try { writeFileSync(fd, JSON.stringify({pid: process.pid, token, startedAt: new Date().toISOString()})); }
    catch (error) { closeSync(fd); ignoreMissing(() => unlinkSync(path)); throw error; }
    closeSync(fd);
    return () => {
      if (lockType(path)?.isFile() && readLockOwner(path)?.token === token) ignoreMissing(() => unlinkSync(path));
    };
  }
  throw locked(path);
}

/** One writer for a character file, including servers launched on different ports. */
export function acquireCharacterFile(path: string): () => void {
  // The Android worker holds an OS lock for its lifetime, including app death.
  if (process.platform === 'android' && process.env.DND_ANDROID_CHARACTER_LOCK === 'flock') {
    return () => {};
  }
  const canonical = join(realpathSync(dirname(path)), basename(path));
  const lock = `${canonical}.lock`;
  const unlock = openCharacterLock(lock);
  let active = true;
  const release = () => {
    if (!active) return;
    active = false;
    try { unlock(); } finally { process.off('exit', release); }
  };
  process.once('exit', release);
  return release;
}

function writeFlushed(path: string, data: Uint8Array) {
  const fd = openSync(path, 'wx');
  try { writeFileSync(fd, data); fsyncSync(fd); }
  finally { closeSync(fd); }
}

const replacementWait = new Int32Array(new SharedArrayBuffer(4));
const replacementDelays = [25, 50, 100, 200, 400];

function replaceFile(from: string, to: string) {
  for (let attempt = 0; ; attempt++) {
    try { renameSync(from, to); return; }
    catch (error) {
      // Windows readers can briefly deny rename/delete sharing. Retry the same
      // atomic operation for at most 775 ms; never delete or truncate the target.
      const code = (error as NodeJS.ErrnoException).code;
      if (process.platform !== 'win32' || !['EPERM', 'EACCES', 'EBUSY'].includes(code ?? '')
        || attempt >= replacementDelays.length) throw error;
      Atomics.wait(replacementWait, 0, 0, replacementDelays[attempt]);
    }
  }
}

/** Keep the last verified commit recoverable even if the on-disk primary was damaged. */
export function writeCharacterFile(path: string, data: Uint8Array, previous?: Uint8Array) {
  const suffix = `${process.pid}.${randomUUID()}.tmp`;
  const pending = `${path}.${suffix}`;
  const backupPending = `${path}.bak.${suffix}`;
  try {
    writeFlushed(pending, data);
    if (previous) {
      writeFlushed(backupPending, previous);
      replaceFile(backupPending, `${path}.bak`);
    }
    replaceFile(pending, path);
  } finally {
    for (const file of [pending, backupPending]) if (existsSync(file)) unlinkSync(file);
  }
}
