// Gives a test run a temporary folder of its own and removes it when the run ends.
// Tests make their projects under `os.tmpdir()` and leave them there; without this they
// pile up in the system's temporary folder run after run, and a project that sits
// straight in it would make that whole folder its folder of projects.
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export default function setup(): () => void {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'trayful-tests-'));
  // `os.tmpdir()` reads TMPDIR on Linux and macOS, and TEMP or TMP on Windows.
  for (const name of ['TMPDIR', 'TEMP', 'TMP']) process.env[name] = dir;
  return () => rmSync(dir, { recursive: true, force: true });
}
