// A server to which people sign in with the browser: the app opens its page there, and the browser comes back to the
// app with the result. Each account has a server of its own that goes on from here.
import { createHash } from 'node:crypto';

export class SignIn {
  /** The app around the page, whose browser the person uses. */
  host;
  /** What the app asked for when it opened the browser. */
  asked;
  /** What the browser brings back if the person agrees, and what it brings in any case. */
  granted = { code: 'test-code' };
  always = {};

  /** The address to which the browser comes back. `result` changes what the server adds to it. */
  back(result = {}) {
    this.asked = new URL(this.host.opened.at(-1)).searchParams;
    const back = new URL(this.asked.get('redirect_uri'));
    back.search = new URLSearchParams({
      state: this.asked.get('state'),
      ...this.always,
      ...(!result.error && this.granted),
      ...result,
    });
    return back.href;
  }

  /** The person signs in with the browser. */
  allow(result) {
    return this.host.browse(this.back(result));
  }

  /** The person cancels in the browser. */
  deny() {
    return this.host.browse(this.back({ error: 'access_denied' }));
  }

  /** Whether a token is asked for by the one who opened the browser. */
  isSame(form) {
    const hash = createHash('sha256').update(form.get('code_verifier'));
    return hash.digest('base64url') === this.asked.get('code_challenge');
  }
}
