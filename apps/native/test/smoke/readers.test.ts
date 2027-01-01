/**
 * What a screen reader on Linux finds in the app. It is asked over the desktop’s own bus, as a real one does it. What a Mac is told
 * is tried from inside of a window, see `packages/access/native/trial`.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { test, type TestContext } from 'node:test';
import { homeFor, start, until } from './door.ts';

/** What a desktop brings along for programs that help people to use others. */
const IS_THERE = existsSync('/usr/share/dbus-1/services/org.a11y.Bus.service');
const REGISTRY = 'org.a11y.atspi.Registry';
const ROOT = '/org/a11y/atspi/accessible/root';
const ACCESSIBLE = 'org.a11y.atspi.Accessible';
/** A program’s name on the bus, and the path of something in it. */
type Thing = [who: string, path: string];

/** Calls something on a bus and gives the first value of its answer, if that has one. */
function call(bus: string, [who, path]: Thing, ...what: string[]) {
  const whole = [`--address=${bus}`, '--json=short', 'call', who, path];
  const answer = execFileSync('busctl', [...whole, ...what], {
    encoding: 'utf8',
  });
  return answer && JSON.parse(answer).data[0];
}
const childrenOf = (bus: string, thing: Thing): Thing[] =>
  call(bus, thing, ACCESSIBLE, 'GetChildren');
const roleOf = (bus: string, thing: Thing): string =>
  call(bus, thing, ACCESSIBLE, 'GetRoleName');
const nameOf = (bus: string, thing: Thing): string =>
  call(
    bus,
    thing,
    'org.freedesktop.DBus.Properties',
    'Get',
    'ss',
    ACCESSIBLE,
    'Name'
  ).data;
/** The first thing in another one with this role and name. */
function find(
  bus: string,
  from: Thing,
  role: string,
  name: string
): Thing | undefined {
  for (const one of childrenOf(bus, from)) {
    if (roleOf(bus, one) === role && nameOf(bus, one) === name) return one;
    const inner = find(bus, one, role, name);
    if (inner) return inner;
  }
  return undefined;
}

/** A bus for the programs of a desktop that nobody sees. It starts what screen readers need once one asks for it. */
async function desktop(t: TestContext) {
  const bus = spawn(
    'dbus-daemon',
    ['--session', '--nofork', '--print-address'],
    { stdio: ['ignore', 'pipe', 'ignore'] }
  );
  t.after(() => bus.kill());
  const [line] = await once(bus.stdout, 'data');
  // Programs that it starts have the same output, and some of them live longer.
  bus.stdout.destroy();
  return String(line).trim();
}
const HELPERS: Thing = ['org.a11y.Bus', '/org/a11y/bus'];
/** Somebody starts a screen reader. Gives the bus on which that talks with programs. */
function startReading(session: string): string {
  const properties = 'org.freedesktop.DBus.Properties';
  const is = ['org.a11y.Status', 'IsEnabled', 'b', 'true'];
  call(session, HELPERS, properties, 'Set', 'ssv', ...is);
  return call(session, HELPERS, 'org.a11y.Bus', 'GetAddress');
}
const firstProgram = (bus: string) =>
  until('the app was there for screen readers', () =>
    childrenOf(bus, [REGISTRY, ROOT]).at(0)
  );

test(
  'a screen reader that starts later finds the window, and the app goes on without it',
  { skip: !IS_THERE },
  async (t) => {
    const session = await desktop(t);
    const settings = { DBUS_SESSION_BUS_ADDRESS: session };
    const app = start(t, homeFor(t), undefined, settings);
    assert.equal(await app.tell('window'), 'true');
    const bus = startReading(session);
    const program = await firstProgram(bus);
    assert.equal(roleOf(bus, program), 'application');
    const frame = childrenOf(bus, program)[0]!;
    assert.equal(roleOf(bus, frame), 'frame');
    const button = find(bus, frame, 'button', 'Settings');
    assert.ok(button);
    call(bus, button, 'org.a11y.atspi.Action', 'DoAction', 'i', '0');
    await until('the settings were open', () =>
      find(bus, frame, 'dialog', 'Settings')
    );
    // Everything for screen readers ends, and then somebody starts another one.
    const daemon: Thing = ['org.freedesktop.DBus', '/org/freedesktop/DBus'];
    const whose = ['GetConnectionUnixProcessID', 's', HELPERS[0]];
    process.kill(call(session, daemon, daemon[0], ...whose), 'SIGKILL');
    assert.equal(await app.tell('window'), 'true');
    const next = startReading(session);
    assert.equal(roleOf(next, await firstProgram(next)), 'application');
    assert.equal(await app.quit(), 0);
  }
);
