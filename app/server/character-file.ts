import { closeSync, existsSync, fsyncSync, openSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

/** One writer for a character file, including servers launched on different ports. */
export function acquireCharacterFile(path: string): () => void {
  // The Android worker holds an OS lock for its lifetime, including app death.
  if (process.platform === 'android' && process.env.DND_ANDROID_CHARACTER_LOCK === 'flock') {
    return () => {};
  }
  const canonical = join(realpathSync(dirname(path)), basename(path));
  const lock = `${canonical}.lock`;
  const token = randomUUID();
  let fd: number;
  try { fd = openSync(lock, 'wx'); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(`Character database is locked: ${lock}. Stop the other server first. After a crash, verify the recorded PID is no longer running before removing this lock.`, { cause: error });
    }
    throw error;
  }
  try { writeFileSync(fd, JSON.stringify({ pid: process.pid, token, startedAt: new Date().toISOString() })); }
  catch (error) { closeSync(fd); unlinkSync(lock); throw error; }
  closeSync(fd);
  const release = () => {
    if (existsSync(lock) && JSON.parse(readFileSync(lock, 'utf8')).token === token) unlinkSync(lock);
    process.off('exit', release);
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

/** Never truncate the live file; a failed replacement leaves the last save intact. */
export function writeCharacterFile(path: string, data: Uint8Array) {
  const suffix = `${process.pid}.${randomUUID()}.tmp`;
  const pending = `${path}.${suffix}`;
  const backupPending = `${path}.bak.${suffix}`;
  try {
    writeFlushed(pending, data);
    if (existsSync(path)) {
      writeFlushed(backupPending, readFileSync(path));
      replaceFile(backupPending, `${path}.bak`);
    }
    replaceFile(pending, path);
  } finally {
    for (const file of [pending, backupPending]) if (existsSync(file)) unlinkSync(file);
  }
}
