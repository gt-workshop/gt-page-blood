/**
 * Signs an app for other people's Macs, and has it notarized by Apple.
 *
 * The identity and the name of the login for Apple come from the environment,
 * as in the original. Neither of them is secret.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run as runs, type Run } from './run.ts';

export type Signer = {
  /** The full name of the certificate in the keychain. */
  identity: string;
  /** What `notarytool store-credentials` was given as a name. */
  profile: string;
};

export function signerFrom(env: NodeJS.ProcessEnv): Signer {
  const identity = env.GT_PAGE_MAC_SIGN_IDENTITY?.trim() ?? '';
  const profile = env.GT_PAGE_MAC_NOTARY_PROFILE?.trim() ?? '';
  if (!/^Developer ID Application: .+ \([A-Z0-9]{10}\)$/.test(identity))
    throw new Error(
      'Set GT_PAGE_MAC_SIGN_IDENTITY to the full Developer ID Application certificate name.'
    );
  if (!profile)
    throw new Error(
      'Set GT_PAGE_MAC_NOTARY_PROFILE to your notarytool Keychain profile name.'
    );
  return { identity, profile };
}

/** The ten signs by which Apple knows who signs. They stay when a certificate is made anew. */
export const teamOf = ({ identity }: Signer) => identity.slice(-11, -1);

/** Sends a file to Apple and waits for the verdict. Fails when it isn't good. */
function notarize(file: string, { profile }: Signer, run: Run) {
  const login = ['--keychain-profile', profile];
  run('xcrun', ['notarytool', 'submit', file, ...login, '--wait']);
}

/** Signs an app, has it notarized, and checks it as another Mac will. */
export function signApp(app: string, signer: Signer, run: Run = runs) {
  // It makes no code while it runs, so that it needs none of the exceptions that Electron does.
  const sign = ['--sign', signer.identity, '--options', 'runtime'];
  run('codesign', ['--force', ...sign, '--timestamp', app]);
  const folder = mkdtempSync(join(tmpdir(), 'gt-page-notarize-'));
  try {
    const zip = join(folder, 'GT Page.zip');
    run('ditto', ['-c', '-k', '--keepParent', app, zip]);
    notarize(zip, signer, run);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  run('xcrun', ['stapler', 'staple', app]);
  const program = `${app}/Contents/MacOS/GT Page`;
  run('lipo', [program, '-verify_arch', 'x86_64', 'arm64']);
  run('codesign', ['--verify', '--deep', '--strict', app]);
  run('xcrun', ['stapler', 'validate', app]);
  run('spctl', ['--assess', '--type', 'execute', app]);
}

/** The same for a disk image. */
export function signImage(image: string, signer: Signer, run: Run = runs) {
  run('codesign', ['--sign', signer.identity, '--timestamp', image]);
  notarize(image, signer, run);
  run('xcrun', ['stapler', 'staple', image]);
  run('xcrun', ['stapler', 'validate', image]);
  const opening = ['--type', 'open', '--context', 'context:primary-signature'];
  run('spctl', ['--assess', ...opening, image]);
}
