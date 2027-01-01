// Lets only so many native builds run at a time on a computer, in the order in which somebody asked for them. Each needs up
// to 3 GB of memory, and once there is none left all of them wait for the disk. Builds of JavaScript have turns of their
// own, see `tools/bloodjs/kept.mjs`.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { totalmem } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { isAlive } from '../tools/bloodjs/kept.mjs';

/** How many may run. Other programs need memory too. */
const AT_ONCE = Math.max(1, Math.floor(totalmem() / (12 * 2 ** 30)));
/** Who still stands in line after this long has been forgotten there. */
const STUCK_MS = 3 * 60 * 60 * 1000;

/** Whether a command needs a turn. A shell can have such a one anywhere in its line. */
export const needsTurn = (command) =>
  command[0] === 'blood' ||
  /\bblood (?:build|check|lint|run|test)\b|\bcheck-blood\.mjs\b|--test\b/.test(
    command.join(' ')
  );

/**
 * Waits until it is this process's turn, which lasts until it ends. The line is a folder with a file for each that stands
 * in it, called after when it came and its number.
 */
export async function takeTurn(line, atOnce = AT_ONCE) {
  mkdirSync(line, { recursive: true });
  const own = `${Date.now()}-${process.pid}`;
  writeFileSync(join(line, own), '');
  process.on('exit', () => rmSync(join(line, own), { force: true }));
  for (let hasSaid = false; ; hasSaid = true) {
    const others = inLine(line).indexOf(own) + 1 - atOnce;
    if (others <= 0) return;
    if (!hasSaid)
      console.error(`Waiting for other builds on this computer: ${others}`);
    await setTimeout(500);
  }
}

/** Who stands in line, the first one first. Those that have ended without a word go. */
function inLine(line) {
  return readdirSync(line)
    .sort()
    .filter((one) => {
      const [since, pid] = one.split('-').map(Number);
      if (Date.now() - since < STUCK_MS && isAlive(pid)) return true;
      rmSync(join(line, one), { force: true });
      return false;
    });
}
