/** The copies of GT Page that run on this computer, whoever has started them, on Windows and on Linux. */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { LINUX_PROGRAM, NAME } from '../../build/about.ts';
import { until } from '../smoke/door.ts';

/** The number that the system has given to a program, and where its file is. */
type Program = { id: number; path: string };

function onWindows(): Program[] {
  const command = `Get-Process '${NAME}' -ErrorAction Ignore | ForEach-Object { "$($_.Id) $($_.Path)" }`;
  const list = execFileSync(
    'powershell',
    ['-NoProfile', '-Command', `${command}; exit 0`],
    { encoding: 'utf8' }
  );
  return list
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const end = line.indexOf(' ');
      return { id: Number(line.slice(0, end)), path: line.slice(end + 1) };
    });
}
function onLinux(): Program[] {
  return readdirSync('/proc')
    .filter((name) => /^\d+$/.test(name))
    .flatMap((id) => {
      try {
        const path = readlinkSync(`/proc/${id}/exe`);
        return path.endsWith(`/${LINUX_PROGRAM}`)
          ? [{ id: Number(id), path }]
          : [];
      } catch {
        // It has just ended, or is somebody else’s.
        return [];
      }
    });
}
/** Those of ours. The Electron app has programs with the same names, but doesn’t know anything about itself. */
const running = () =>
  (process.platform === 'win32' ? onWindows() : onLinux()).filter(({ path }) =>
    existsSync(join(dirname(path), 'resources/about.json'))
  );

/** Waits until the next version runs, which an installer has started, and closes it as a person would. */
export async function closeNext() {
  await until(
    'the next version had been started',
    () => running().length || undefined
  );
  await until('the next version had been closed', () => {
    const programs = running();
    for (const { id } of programs) close(id);
    return programs.length ? undefined : true;
  });
}
function close(id: number) {
  // Without its window, it can't be asked yet. It may also have ended.
  try {
    if (process.platform === 'win32')
      execFileSync('taskkill', ['/PID', `${id}`], { stdio: 'ignore' });
    else process.kill(id, 'SIGTERM');
  } catch {}
}
