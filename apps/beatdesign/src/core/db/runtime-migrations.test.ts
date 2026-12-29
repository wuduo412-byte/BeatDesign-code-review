import test from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('packaged migrations upgrade previously auto-upgraded databases without changing user data', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'beatdesign-migration-'));
  // The native libSQL driver can retain handles after close() on Windows.
  // Release the test process before cleaning the temporary on-disk database.
  const fixture = fileURLToPath(new URL('./runtime-migrations.fixture.ts', import.meta.url));
  try {
    await promisify(execFile)(process.execPath, ['--import', 'tsx', fixture, directory], { windowsHide: true });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
