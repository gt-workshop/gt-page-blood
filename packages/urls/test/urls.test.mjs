// Addresses, their escapes and queries, in every build, against the browser's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { native } from '../../../tools/bloodjs/test/native.mjs';
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';

// Stands between two parts of a question or an answer, and is in no text.
const BETWEEN = '\u{10fffe}';
const shared = `
priv fn shown(url: Option<urls.Url>) -> str {
    let .Some(u) = url else { return "none" }
    let names = "\${u.href}$BETWEEN\${u.protocol}$BETWEEN\${u.username}$BETWEEN\${u.password}$BETWEEN\${u.hostname}"
    "$names$BETWEEN\${u.port}$BETWEEN\${u.pathname}$BETWEEN\${u.search}$BETWEEN\${u.hash}$BETWEEN\${u.origin}"
}
priv fn perhaps(text: Option<str>) -> str { if text is .Some(t) { "=$t" } else { "none" } }
priv fn in_pairs(parts: Vec<str>) -> Vec<(str, str)> {
    let all: Vec<(str, str)> = []
    let i: u64 = 1
    while i + 1 < parts.len() {
        all.push((parts[i].clone(), parts[i + 1].clone()))
        i += 2
    }
    all
}
priv const BETWEEN: str = "\\u{10fffe}"
pub fn answer(question: str) -> str {
    let parts = question.split(BETWEEN)
    match parts[0] {
        "parse" => shown(urls.parse(parts[1]))
        "resolve" => shown(urls.resolve(parts[1], parts[2]))
        "encode" => urls.encode(parts[1])
        "decode" => perhaps(urls.decode(parts[1]))
        "params" => std.text.join(["$name$BETWEEN$value" for (name, value) in urls.params(parts[1])], BETWEEN)
        "param" => perhaps(urls.param(parts[1], parts[2]))
        _ => urls.query(in_pairs(parts))
    }
}
`;
const ask = native(shared, ['urls']);
const { checked, fast } = await build(shared, ['urls']);

const seed = seedOr(1);
let state = seed;
function random(n) {
  state = (Math.imul(state, 1103515245) + 12345) >>> 0;
  return Math.floor((state / 2 ** 32) * n);
}
const pick = (list) => list[random(list.length)];
const some = (list, most) =>
  Array.from({ length: random(most + 1) }, () => pick(list)).join('');

/** Compares the answers to questions, of which each has what the browser says. */
function same(questions, { inJavaScript = questions.length } = {}) {
  const asked = questions.map(({ parts }) => parts.join(BETWEEN));
  const answers = ask(asked);
  questions.forEach(({ parts, real, inFast = true }, i) => {
    const note = `${JSON.stringify(parts)}, seed ${seed}`;
    assert.equal(answers[i], real, `native, ${note}`);
    if (i >= inJavaScript) return;
    assert.equal(checked.answer(asked[i]), real, `checked, ${note}`);
    if (inFast) assert.equal(fast.answer(asked[i]), real, `fast, ${note}`);
  });
}

const shown = (u) =>
  u
    ? [
        u.href,
        u.protocol,
        u.username,
        u.password,
        u.hostname,
        u.port,
        u.pathname,
        u.search,
        u.hash,
        u.origin,
      ].join(BETWEEN)
    : 'none';
const parsed = (text) => ({
  parts: ['parse', text],
  real: shown(URL.parse(text)),
});
const resolved = (text, base) => ({
  parts: ['resolve', text, base],
  real: shown(URL.parse(text, base)),
});

const SCHEMES =
  'https:// https:// http:// HTTPS:// ftp:// ws:// wss:// file:// file: https: http:/ https:\\\\ https:\\/ https:/// gtpage:// gtpage: mailto: data: javascript: blob:https:// a+b.c-d:// 1x:// // :'.split(
    ' '
  );
const USERS =
  ' | | |me@|me:pw@|:pw@|@|a@b@|a b:c/d@|é:ü@|%40@|a:b:c@|a%zz@|a|b^`{}@|[a]@'
    .split('|')
    .map((user) => user.trim());
const HOSTS = [
  // Names.
  'example.com EXAMPLE.com localhost loc%61lhost a..b .a a. a.. . .. -a- a_b * ab--c a%20b a%2eb a%2Fb %61.com a%zz a%',
  'a^b a|b a<b a>b a~b a`b a{b} a"b a!b$c&d(e)f*g+h,i;j=k',
  // Names beyond ASCII, and how they are written in it.
  'exämple.com xn--exmple-cua.com XN--EXMPLE-CUA.com xn-- xn--a xn--a.com xn--0.com xn--é xn--ls8h.la xn--a-ecp.ru é--c',
  'ß.de faß.de ＥＸ.com a。b a．b 日本語.jp 😀.com a\u00adb \u00ad ا.com א.com İ K ǅ ① ½ Σ σς ﬀ ℌ 한국 ≠ ⒈ ℀ a%C3%A9b a%C3b',
  // Numbers.
  '1.2.3.4 1.2 0x7f.1 017700000001 4294967295 4294967296 1.2.3.4.5 1.2.3.256 256.1 1.16777215 1.16777216 0 09 08.1 0x',
  '0xg 1.0xg 1e3 1. 1.. 1.2.3.4. .1 a.1 a.1. a.0x a.09 1.2.3.４ ０x７f.1',
  '[::1] [1:2:3:4:5:6:7:8] [::ffff:1.2.3.4] [::1 [1::2::3] [::1%25eth0] [::] [1:0:0:2:0:0:0:3] [1:0:0:2:3:0:0:4] [::1.2.3]',
  '[::01.2.3.4] [12345::] [ABCD::EF] [] [:1] [1:] [::1]x [1:2:3:4:5:6:1.2.3.4] [1:2:3:4:5:6:7::] [v1.a]',
]
  .flatMap((line) => line.split(' '))
  .concat('', 'a b', 'a\tb', 'a\0b', 'é'.repeat(70), 'a'.repeat(64));
const PORTS = ['', '', '', ':', ':80', ':443', ':21', ':0', ':0080', ':65535'];
PORTS.push(':65536', ':8a', ':-1', ': 80', ':80:90', ':8\t0', ':٣');
const PATHS =
  '/ /a/b /a/../b /./a /.. /a//b \\a\\b /%2e/a /%2E%2e/a /.%2e /a/.%2E/ /a/%2e. /é /%zz /%C3%A9 /%c3%a9 /C:/x /C|/x /C|/../x /a/C|/.. /"<>`{}|^[]~!$&()*+,=:@\' /a/b/.. /... // ///a /.//a /a/..//b /..a ./a ../a C:/x /a%2fb /日本/😀'.split(
    ' '
  );
PATHS.push('', '', '', '/a b', '/ ', '/a\x7f', '/a\x01', '/a\u00a0');
const QUERIES =
  '? ?a=1 ?é ?% ?? ?"<>`{}|^[]\\\' ?a=b&c=d ?%zz ?/../x ?日本 ?+'.split(' ');
QUERIES.push('', '', '', '', '?a b', '?a\tb', '?\x7f');
const HASHES = '# #a #é #"<>`{}|^[]\\\' #% ## #a?b #/../x #a#b #😀'.split(' ');
HASHES.push('', '', '', '', '#a b', '#\x01');
const ODD =
  '/ \\ : @ ? # % [ ] . .. %2e %25 %20 | ^ " \' < > ` { } ~ + & = ; , $ ! * ( ) a Z 0 9 é ß 日 😀 \u0301 \u200b \ufffd \u3002'.split(
    ' '
  );
ODD.push(' ', '\t', '\n', '\r', '\0', '\x1f', '\x7f', '\u00a0', '\ufeff');

const address = () =>
  [SCHEMES, USERS, HOSTS, PORTS, PATHS, QUERIES, HASHES].map(pick).join('');
/** The same with up to three small changes. */
function changed(text) {
  const list = Array.from(text);
  for (let n = random(4); n > 0; n--)
    list.splice(
      random(list.length + 1),
      random(2),
      ...(random(4) ? [pick(ODD)] : [])
    );
  return list.join('');
}
test('addresses have the parts that the browser gives them', () => {
  const questions = HOSTS.flatMap((host) =>
    [
      `https://${host}/`,
      `http://${host}:80`,
      `gtpage://${host}/`,
      `file://${host}/x`,
      `ws://u@${host}`,
    ].map(parsed)
  );
  for (let i = 0; i < 30_000; i++) questions.push(parsed(changed(address())));
  same(questions, { inJavaScript: 5000 });
});

test('a name has one direction in each part, and joiners where a script needs them', () => {
  // Letters that join on both sides, on one and on none, digits, marks, signs that take a vowel away, and what has no
  // direction, out of scripts that are written to the left and to the right.
  const pieces =
    'a 1 - _ é ß Ω я א ב ּ ا ب ر ز ة ء ـ ً َ ٱ ٠ ٩ ۰ ۵ ܐ ܒ ܪ ߊ ߫ 𐡀 𞤀 𞤣 𞥐 क ् ि ष ക ് া ক ্ ᠠ ᠨ ꡀ ꡲ ่ ก ၀ 日 ー ・ · ٪ ؟ 😀 👩 ️ ֿ ̈ ͏ ᮪ 𑁆 xn--1-zhc xn-- .'.split(
      ' '
    );
  pieces.push('\u200c', '\u200d', '\u200c', '\u200d', '\u200c\u200c', '.');
  const any = () => {
    // Any character of the scripts with rules of their own, or of them all.
    const [from, to] = pick([
      [0x590, 0x8ff],
      [0x900, 0x109f],
      [0x1800, 0x18af],
      [0xa840, 0xa87f],
      [0x10800, 0x10fff],
      [0x1e800, 0x1e95f],
      [0x80, 0xd7ff],
      [0xe000, 0x1ffff],
    ]);
    return String.fromCodePoint(from + random(to - from + 1));
  };
  const questions = [];
  for (let i = 0; i < 60_000; i++) {
    const name = Array.from({ length: random(6) + 1 }, () =>
      random(4) ? pick(pieces) : any()
    ).join('');
    questions.push(parsed(`${pick(['https', 'ws', 'file', 'app'])}://${name}`));
  }
  const taken = questions.filter(({ real }) => real !== 'none').length;
  assert.ok(taken > 10_000, `${taken} names that a browser takes`);
  same(questions, { inJavaScript: 2000 });
});

test('links lead where they lead in a browser', () => {
  const bases =
    'https://example.com/a/b?c#d http://u:p@h:81/x/ https://example.com ws://h/a https: file:///C:/a/b file://host/a file:/// file://host/C:/a mailto:x data:text/plain,x gtpage://app/index.html gtpage:/a/b gtpage:a gtpage: gtpage://app gtpage:/.//x about:blank blob:https://example.com/x notes.md'.split(
      ' '
    );
  const links =
    '#x # ?y ? /p //h2/p // /// ../x ./ . .. ... x:y https:x https:/x https: https:// http:x file:x file: file:/x file:///x C|/x C:/x C| /C|/x \\x /\\h/x \\\\h\\x ///h a/b/../../../c notes.md ä %2e%2e/x .//x ..//x x?y#z x#y?z ;a mailto:a@b gtpage:x gtpage:/x gtpage://y/../z a:b 1:2 : :: @ a@b /..//x /.//x'.split(
      ' '
    );
  links.push('', 'a b', ' x ', 'notes.md#a b', 'data:,x#y z', 'data:,x y  ');
  const questions = bases.flatMap((base) =>
    links.map((link) => resolved(link, base))
  );
  for (let i = 0; i < 20_000; i++)
    questions.push(
      resolved(
        random(2) ? changed(pick(links)) : changed(address()),
        random(4) ? pick(bases) : changed(address())
      )
    );
  same(questions, { inJavaScript: 5000 });
});

const utf8 = new TextDecoder('utf-8', { ignoreBOM: true });
/**
 * What a part of a query says, by the steps of the URL standard. Browsers say the same, but Node garbles the rest of a
 * part with an escape that isn't a character.
 */
const plain = (part) =>
  utf8.decode(
    Buffer.from(
      Buffer.from(part.replaceAll('+', ' '))
        .toString('latin1')
        .replace(/%([\da-f]{2})/gi, (_, digits) =>
          String.fromCharCode(parseInt(digits, 16))
        ),
      'latin1'
    )
  );
const standard = (query) =>
  query
    .replace(/^\?/, '')
    .split('&')
    .filter(Boolean)
    .map((pair) => {
      const [, name, value] = /^([^=]*)=?([^]*)$/.exec(pair);
      return [plain(name), plain(value)];
    });

test('escapes and queries are read and written as in a browser', () => {
  const pieces =
    'a B 1 + % %2 %20 %2B %25 %zz %C3%A9 %c3%a9 %C3 %A9 %E6%97%A5 %E6%97 %F0%9F%98%80 %F0%9F%98 %ED%A0%80 %C0%80 %FF %EF%BB%BF %F4%90%80%80 %00 & = && == ? # ; , / : @ \' " ( ) * ! ~ - _ . \\ | ^ ` { } [ ] < > é 日 😀 \u0301 \ufeff \ufffd \u2028 \uffff name x=1 a=b&c=d $'.split(
      ' '
    );
  pieces.push(' ', '\t', '\n', '\r', '\0', '\x7f', '\x80');
  const text = () => some(pieces, 7);
  const perhaps = (f) => {
    try {
      const found = f();
      return found === undefined ? 'none' : `=${found}`;
    } catch {
      return 'none';
    }
  };
  const questions = [];
  for (let i = 0; i < 10_000; i++) {
    const [a, b] = [text(), text()];
    const list = standard(a);
    const query = { real: list.flat().join(BETWEEN) };
    // The fast build asks Node.
    const inFast =
      [...new URLSearchParams(a)].flat().join(BETWEEN) === query.real;
    const name = list.length && random(4) ? pick(list)[0] : b;
    const pairs = Array.from({ length: random(4) }, () => [text(), text()]);
    questions.push(
      { parts: ['encode', a], real: encodeURIComponent(a) },
      { parts: ['decode', a], real: perhaps(() => decodeURIComponent(a)) },
      { parts: ['params', a], real: query.real, inFast },
      {
        parts: ['param', a, name],
        real: perhaps(() => list.find(([own]) => own === name)?.[1]),
        inFast,
      },
      {
        parts: ['query', ...pairs.flat()],
        real: new URLSearchParams(pairs).toString(),
      }
    );
  }
  same(questions);
});
