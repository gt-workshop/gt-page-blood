// All of our Google Docs as a program for tests: the account, the document that is open, its comments and its dialogs. The
// person's answers at Google and the connection come from the test.
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { Computer, COMPUTER, TOLD } from './computer.mjs';
import { whole } from './theirs.mjs';

const source = String.raw`
${COMPUTER}
${TOLD}
pub struct App {
    pool: doc.Pool
    state: google.State
    links: library.Links
    asks: Vec<google.Ask> = []
    is_covered: bool = false
}
pub fn start(can_sign_in: bool) -> App { App { pool: doc.Pool.new(), state: google.State.start(can_sign_in), links: library.Links {} } }
pub fn tell(mut a: App, move msg: google.Msg, now: f64) {
    if msg is .Covered(is_covered) { a.is_covered = is_covered }
    a.state.on(mut a.pool, move msg, now, mut a.asks)
    let acts = a.links.watch(opened(a))
    follow_links(mut a, move acts, now)
}
pub fn next_ask(mut a: App) -> Option<google.Ask> { a.asks.try_remove(0) }
/// The person's text, as the editor gives it.
pub fn edit(mut a: App, content: str, now: f64) {
    let n = a.pool.from_json(read(content)) ?? a.pool.node(.Title, [])
    tell(mut a, .Edit(n), now)
}

// Links, which the library leads.

fn opened(a: App) -> library.Open { library.Open { id: "local", is_busy: a.state.is_busy() || a.is_covered } }
pub fn paste(mut a: App, text: str, now: f64) -> bool {
    let .Some(link) = google.library_link(text) else { return false }
    let can_open = opened(a).can_open()
    if can_open { tell_links(mut a, .Paste { link, text: text.clone() }, now) }
    can_open
}
pub fn tell_links(mut a: App, move msg: library.LinkMsg, now: f64) {
    let acts = a.links.on(move msg, opened(a))
    acts.append_move(a.links.watch(opened(a)))
    follow_links(mut a, move acts, now)
}
fn follow_links(mut a: App, move acts: Vec<library.LinkAct>, now: f64) {
    for act in move acts {
        match move act {
            .Open { link, turn } => if google.read_link(link.url) is .Some(own) { tell(mut a, .Link(.Open { link: own, turn }), now) }
            .Proceed { turn, .. } => tell(mut a, .Link(.Proceed(turn)), now)
            .Stop => tell(mut a, .Link(.Stop), now)
            .ShowLive => tell(mut a, .Link(.Show), now)
            _ => ()
        }
    }
}
pub fn perform(move job: google.Job) -> google.Msg needs { std.tasks.Tasks } {
    provide { Line, js.Clock, js.Random, Window, Room } { google.perform(move job) }
}
pub fn shown(a: App) -> str { told_all(a.state, a.pool, a.links).done().write() }
`;
const { fast: ours } = await build(
  source,
  ['host', 'json', 'doc', 'library', 'google'],
  { onlyFast: true }
);

/** Ours, which is told what happens and says what to do. */
export class Ours extends Computer {
  #app = ours.start(true);
  isCovered = false;
  tell(msg) {
    if (msg.$ === 'Covered') this.isCovered = msg._0;
    ours.tell(this.#app, msg, Date.now());
    this.#carryOut();
  }
  wake() {
    this.tell({ $: 'Covered', _0: this.isCovered });
  }
  edit(content) {
    ours.edit(this.#app, JSON.stringify(content), Date.now());
    this.#carryOut();
  }
  paste(link) {
    const isOpening = ours.paste(this.#app, link, Date.now());
    this.#carryOut();
    return isOpening;
  }
  tellLinks(msg) {
    ours.tellLinks(this.#app, msg, Date.now());
    this.#carryOut();
  }
  #carryOut() {
    for (let ask; (ask = ours.nextAsk(this.#app)) !== undefined; )
      this.#does[ask.$ ?? ask](ask);
  }
  #does = {
    Do: ({ _0: job }) => this.#does.DoAs({ job }),
    DoAs: ({ name, job }) =>
      void this.run(
        name,
        () => ours.perform(job),
        (msg) => msg
      ),
    Stop: ({ _0: name }) => this.stop(name),
    After: ({ name, ms, msg }) => {
      const act = () => this.tell(msg);
      if (msg._0 === 'Save') this.afterAll(name, ms, act);
      else this.after(name, ms, act);
    },
    Forget: ({ _0: name }) => this.forget(name),
    Show: () => this.note('show'),
    Left: () => this.note('left'),
    ShowCopy: ({ _0: copy }) =>
      this.note('copy', copy.title, whole(copy.content)),
    Link: ({ _0: msg }) => this.tellLinks(msg),
  };
  state() {
    const { content, ...state } = JSON.parse(ours.shown(this.#app));
    return { ...state, ...(content && { content: whole(content) }) };
  }
}
