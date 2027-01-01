// A slow line between the host and the browser. Everything that was asked for shares it, and what the browser needs
// most goes first, as it says with each request (RFC 9218). Good hosts do the same. The browser's own slow line
// doesn't: there a picture at the end of the page takes as much of it as the styles without which nothing is shown.
const PIECE = 4096;

const until = (time) =>
  new Promise((resolve) =>
    setTimeout(resolve, Math.max(0, time - performance.now()))
  );

export class Line {
  #delay;
  #speed;
  #connected = new WeakSet();
  #waiting = [];
  #isBusy = false;

  /** `delay` is the time there and back in milliseconds, and `speed` is in megabits per second. */
  constructor({ delay, speed }) {
    this.#delay = delay;
    this.#speed = (speed * 1e6) / 8 / 1000;
  }

  /** The way of a request and its answer. The first ones of a connection wait until both ends have greeted each other. */
  async arrive({ stream: { session } }) {
    const isFirst = !this.#connected.has(session);
    this.#connected.add(session);
    await until(performance.now() + this.#delay * (isFirst ? 3 : 1));
  }

  send(request, response, body = Buffer.alloc(0)) {
    const [, urgency = 3] = /u=(\d)/.exec(request.headers.priority) ?? [];
    this.#waiting.push({ response, rest: body, urgency: Number(urgency) });
    if (!this.#isBusy) this.#run();
  }

  async #run() {
    this.#isBusy = true;
    let time = performance.now();
    while (this.#waiting.length) {
      const next = this.#waiting.reduce((a, b) =>
        b.urgency < a.urgency ? b : a
      );
      const piece = next.rest.subarray(0, PIECE);
      next.rest = next.rest.subarray(PIECE);
      time += piece.length / this.#speed;
      // A late timer doesn't make the line slower, because the pieces after it follow sooner.
      if (time > performance.now()) await until(time);
      next.response.write(piece);
      if (next.rest.length) continue;
      next.response.end();
      this.#waiting.splice(this.#waiting.indexOf(next), 1);
    }
    this.#isBusy = false;
  }
}
