// Random dates: texts to read, most of them nearly right, and moments to write down and to change.

const WORDS =
  'Jan feb MAR June december Dec. Sept Mon Tue, foo AM PM pm Z GMT UTC EST cest T WE UT (x) ( ) (a(b)c) \u2212 é'.split(
    ' '
  );
const ZONES = [
  'Z',
  'z',
  '+01:00',
  '-0330',
  '+1',
  '+01',
  ' Z',
  '-00:00',
  '+24:00',
];
const PARTS = 'Milliseconds Seconds Minutes Hours Date Month FullYear'.split(
  ' '
);
/** What a date says of itself. */
const READ = [
  'd.getTime()',
  'd',
  'd.getFullYear()',
  'd.getMonth()',
  'd.getDate()',
  'd.getHours()',
  'd.getDay()',
  'd.getUTCDay()',
  'd.toLocaleString()',
  'd.toISOString()',
  'd.toUTCString()',
  'd.getTimezoneOffset()',
];

export class Dates {
  constructor(chance) {
    this.chance = chance;
  }
  program() {
    const uses = Array.from({ length: 30 }, () => this.use());
    return `const go = (use) => { try { return String(use()) } catch (e) { return e.name } };
[${uses.map((use) => `go(() => ${use})`).join(',\n')}].join('\\n')`;
  }
  use() {
    const { chance } = this;
    const kind = chance.below(10);
    if (kind < 3) return `Date.parse(${JSON.stringify(this.iso())})`;
    if (kind < 6) return `Date.parse(${JSON.stringify(this.loose())})`;
    if (kind < 8) return this.changed(`${READ.join(', ')}`);
    if (kind < 9) {
      const steps = this.list(3, () => {
        const part = chance.pick(['', 'UTC']) + chance.pick(PARTS);
        return `d.set${part}(${this.list(4, () => this.given())})`;
      });
      return this.changed(`${steps}, d`);
    }
    return chance.is(0.5)
      ? `+new Date(${this.given()}, ${this.list(6, () => this.given())})`
      : `Date.UTC(${this.list(7, () => this.given())})`;
  }
  changed(steps) {
    return `((d) => [${steps}])(new Date(${this.moment()}))`;
  }
  /** One to `most` of what `make` makes. */
  list(most, make) {
    return Array.from({ length: 1 + this.chance.below(most) }, make).join(', ');
  }

  /** A moment near ours, or as far away as there can be one. */
  moment() {
    const { chance } = this;
    return chance.pick([
      () => chance.below(4e12) - 1e12,
      () => (chance.below(2e9) - 1e9) * 8.64e6,
      () => chance.below(1e9) * 1000,
      () => 8.64e15 - chance.below(1e9),
      () => chance.below(1e9) - 8.64e15,
    ])();
  }
  /** A number for a part of a date, often one that is too large or too small for it. */
  given() {
    const { chance } = this;
    return chance.pick([
      () => chance.below(100) - 20,
      () => chance.below(100) - 20,
      () => chance.below(3000) - 500,
      () => chance.below(1e7) - 5e6,
      () => (chance.below(100) / 7).toFixed(3),
      () => 'NaN',
      () => 'undefined',
    ])();
  }

  two() {
    const most = this.chance.pick([13, 32, 61]);
    return String(this.chance.below(most)).padStart(2, '0');
  }
  year() {
    const { chance } = this;
    if (chance.is(0.1))
      return (
        chance.pick(['+', '-']) + String(chance.below(300_000)).padStart(6, '0')
      );
    const year = chance.pick([chance.below(10_000), 1900 + chance.below(150)]);
    return String(year).padStart(4, '0');
  }
  /** A date such as `2027-01-01T10:20:30.5Z`, or the start of one, and sometimes with a mistake. */
  iso() {
    const { chance } = this;
    const parts = [
      () => this.year(),
      () => `-${this.two()}`,
      () => `-${this.two()}`,
      () =>
        `${chance.pick(['T', 'T', 'T', ' ', 't'])}${this.two()}:${this.two()}`,
      () => `:${this.two()}`,
      () => chance.pick(['.', ',']) + chance.below(10 ** (1 + chance.below(4))),
    ];
    const count = chance.pick([1, 2, 3, 4, 5, 6, 6, 6]);
    let text = parts
      .slice(0, count)
      .map((write) => write())
      .join('');
    if (count > 3 && chance.is(0.6)) text += chance.pick(ZONES);
    if (!chance.is(0.15)) return text;
    const at = chance.below(text.length + 1);
    const other = chance.pick(['', '0', ' ', '-', ':', 'x']);
    return text.slice(0, at) + other + text.slice(at + chance.below(2));
  }
  /** Numbers and words in any order, as people and other programs write dates. */
  loose() {
    const { chance } = this;
    const number = () =>
      chance.pick([
        () => chance.below(13),
        () => chance.below(32),
        () => chance.below(60),
        () => 1900 + chance.below(200),
        () => `0${chance.below(10)}`,
        () => chance.below(1e10),
      ])();
    const piece = () =>
      chance.pick([
        number,
        number,
        () => chance.pick(WORDS),
        () => `${number()}:${number()}`,
        () => `${number()}:${number()}:${number()}`,
        () => `${number()}:${number()}:${number()}.${number()}`,
        () => chance.pick(['+', '-']) + number(),
        () => `+0${chance.below(10)}:${chance.pick(['00', '30', '7', '61'])}`,
      ])();
    const between = () =>
      chance.pick([' ', ' ', ' ', '-', '/', '.', ',', '', ', ', 'T', ':']);
    return Array.from(
      { length: 1 + chance.below(6) },
      () => piece() + between()
    ).join('');
  }
}
