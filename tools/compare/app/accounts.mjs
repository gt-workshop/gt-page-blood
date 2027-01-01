// The accounts that somebody has in a scene. Each has a server of its own, which remembers what the app does there.
import { Google } from '../google.mjs';
import { GitHub } from './github.mjs';
import { OpenAI } from './openai.mjs';
import { Pangram } from './pangram.mjs';

const SERVERS = {
  google: Google,
  github: GitHub,
  chatgpt: OpenAI,
  pangram: Pangram,
};

/**
 * Gives the `accounts` of a scene by their names, and `sites` with all that is out there. `surround` makes the computer
 * around the app: it calls `make` with what the scene says about that, and with the files that the app kept.
 */
export function openAccounts(scene) {
  const accounts = Object.fromEntries(
    Object.entries(SERVERS)
      .filter(([name]) => scene[name])
      .map(([name, Server]) => [name, new Server(scene[name])])
  );
  const { chatgpt, pangram } = accounts;
  const all = Object.values(accounts);
  return {
    accounts,
    sites: Object.assign({}, ...all.map(({ sites }) => sites), scene.sites),
    surround(make) {
      const files = { ...chatgpt?.files, ...pangram?.files };
      const host = make({
        ...scene.app,
        files: { ...files, ...scene.app?.files },
      });
      for (const account of all) account.host = host;
      return host;
    },
  };
}
