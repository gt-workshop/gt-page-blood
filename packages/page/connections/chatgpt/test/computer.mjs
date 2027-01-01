// A computer on which both versions run, with a keychain, a browser and an OpenAI that are made up.
import {
  createCipheriv,
  createDecipheriv,
  createPublicKey,
  verify,
} from 'node:crypto';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { below } from '../../../../chatgpt/test/random.mjs';
import { OpenAI } from './openai.mjs';
import { Ours, fail } from './ours.mjs';
import { Theirs } from './theirs.mjs';

export const START = Date.UTC(2027, 0, 1);
/** The name that a profile gets. */
export const HOST = '3f4c0a1b-2c3d-4e5f-8a9b-0c1d2e3f4a5b';
const bytesOf = (list) => Uint8Array.from(list);

/** The computer that both versions run on, each with files of its own. */
export class Computer {
  opened = { theirs: [], ours: [] };
  pages = { theirs: [], ours: [] };
  /**
   * What keeps the account safe. Whether the person lets the app read and write there, whether the system `asks` them
   * first, and what goes on once they have said so.
   */
  keychain = { noReading: false, noWriting: false, asks: false, waiting: [] };
  secrets = new Map();
  settings = new Map();
  files = new Map();
  /** What the original drew by chance, by size, for ours to draw the same. */
  drawn = new Map();
  constructor(directory) {
    this.directory = directory;
    this.openai = new OpenAI(this.opened.theirs);
    for (const name of ['chatgpt.enc', 'chatgpt.startup'])
      rmSync(join(directory, name), { force: true });
  }
  draw(n) {
    const bytes = Buffer.from(Array.from({ length: n }, () => below(256)));
    this.drawn.set(n, [...(this.drawn.get(n) ?? []), bytes]);
    return bytes;
  }

  /** The app starts, as this build. */
  theirs(build) {
    const { directory, keychain } = this;
    // Its fixes are encrypted in the same way, and ours don't need the keychain.
    const isProfile = (text) => !text.startsWith('{"scope"');
    const permit = (text) =>
      keychain.asks &&
      isProfile(text) &&
      new Promise((resolve) => void keychain.waiting.push(resolve));
    const safeStorage = {
      isAsyncEncryptionAvailable: async () => true,
      async encryptStringAsync(text) {
        await permit(text);
        if (keychain.noWriting && isProfile(text)) throw new Error('private');
        return Buffer.from(text);
      },
      async decryptStringAsync(data) {
        const result = data.toString();
        await permit(result);
        if (keychain.noReading && isProfile(result)) throw new Error('private');
        return { result };
      },
    };
    const { opened, pages } = this;
    return new Theirs({
      directory,
      safeStorage,
      keychainIdentity: build || undefined,
      opened: opened.theirs,
      pages: pages.theirs,
    });
  }

  ours(screen, build) {
    const { keychain, secrets, settings, files, openai } = this;
    const locked = () => fail('host.Locked', { detail: 'private-keychain' });
    const read = (name) =>
      keychain.noReading && secrets.has(name) ? locked() : secrets.get(name);
    let isNewProfile = false;
    const services = {
      net: openai.netFor((why) => fail('host.NoAnswer', why)),
      secrets: {
        get: read,
        set: (name, text) =>
          keychain.noWriting ? locked() : void secrets.set(name, text),
        remove: (name) => void secrets.delete(name),
      },
      settings: {
        get: (name) => settings.get(name),
        set: (name, text) => void settings.set(name, text),
        remove: (name) => void settings.delete(name),
      },
      files: {
        read: (name) => files.get(name),
        write: (name, data) => void files.set(name, [...data]),
        remove: (name) => void files.delete(name),
      },
      browser: { open: (url) => void this.opened.ours.push(url) },
      visits: {
        listen() {},
        next: () => assert.fail('nobody asks for a visit'),
        answer: (_, { status, headers, body }) =>
          void this.pages.ours.push({
            status,
            headers: Object.fromEntries(headers),
            body,
          }),
      },
      crypto: {
        aesGcmSealInto(key, nonce, scope, text, out) {
          const made = createCipheriv(
            'aes-256-gcm',
            bytesOf(key),
            bytesOf(nonce)
          ).setAAD(bytesOf(scope));
          out.push(...made.update(bytesOf(text)), ...made.final());
          out.push(...made.getAuthTag());
        },
        aesGcmOpenInto(key, nonce, scope, sealed, out) {
          const data = bytesOf(sealed);
          const made = createDecipheriv(
            'aes-256-gcm',
            bytesOf(key),
            bytesOf(nonce)
          )
            .setAAD(bytesOf(scope))
            .setAuthTag(data.subarray(-16));
          try {
            const text = made.update(data.subarray(0, -16));
            out.push(...text, ...made.final());
          } catch {
            fail('crypto.Error', 'AuthFailed');
          }
        },
      },
      signatures: {
        isSigned({ modulus, exponent }, message, signature) {
          const part = (bytes) => Buffer.from(bytes).toString('base64url');
          const key = { kty: 'RSA', n: part(modulus), e: part(exponent) };
          return verify(
            'RSA-SHA256',
            bytesOf(message),
            createPublicKey({ key, format: 'jwk' }),
            bytesOf(signature)
          );
        },
      },
      clock: {
        now: () => Date.now() * 1e6,
        wall: () => ({ ns: Date.now() * 1e6 }),
        zoneOffset: () => 0,
        sleep() {},
      },
      random: {
        bytes: (size) => {
          const n = Number(size);
          // A new profile has a key for its fixes too, which the original doesn't need.
          if (n === 12 || isNewProfile) {
            isNewProfile = false;
            return Array(n).fill(7);
          }
          isNewProfile = n === 16;
          if (isNewProfile)
            return [...Buffer.from(HOST.replaceAll('-', ''), 'hex')];
          return [...this.drawn.get(n).shift()];
        },
      },
    };
    return new Ours(services, screen, build, {
      isLocked: ({ job }, memory) =>
        keychain.asks &&
        LOCKED.includes(job.$) &&
        // It only has to be read once, if there is anything.
        (job.$ !== 'Open' || (!memory.profile && secrets.has('chatgpt'))),
      isHeld({ job }) {
        const url = PATHS[job.$];
        return !openai.given && url && openai.isHeld({ url, body: '' });
      },
      patience: () => openai.patience,
    });
  }
  /** The fixes that each version has saved, with the ones first that weren't used for the longest time. */
  fixes() {
    const theirs = this.files.get(join(this.directory, 'chatgpt-fixes.enc'));
    const ours = this.files.get('chatgpt-fixes');
    const profile = JSON.parse(this.secrets.get('chatgpt') ?? '{}');
    return {
      theirs: theirs && JSON.parse(theirs).records,
      ours:
        ours &&
        JSON.parse(openWith(profile.cacheKey, ours)).map(
          ({ key, savedAt, replacement = null, original }) => ({
            key,
            fix: { replacement, original },
            savedAt,
          })
        ),
    };
  }
}
/** Reads the text of a sealed file without asking whom it is for. */
function openWith(key, data) {
  const made = createDecipheriv(
    'aes-256-gcm',
    Buffer.from(key, 'base64url'),
    bytesOf(data.slice(0, 12))
  );
  return made.update(bytesOf(data.slice(12, -16))).toString();
}

/** The jobs of ours that begin with what is secret. */
export const LOCKED = ['Open', 'Begin', 'Save'];
/** The jobs of ours that have to wait for an answer sometimes, and what they ask for. */
export const PATHS = {
  Suggest: '/responses',
  List: '/models',
  Renew: '/token',
  SignOut: '/revoke',
};
