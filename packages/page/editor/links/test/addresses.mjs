// Texts that are addresses, or nearly so.
const SCHEMES = ['', '', '', 'https://', 'http://', 'HTTPS://', 'mailto:', 'MailTo:', 'ftp://', 'javascript:', '//', 'https:/', 'https:', 'data:'];
const HOSTS = [
  ...['example.org', 'Example.ORG', 'a.b', 'a.bc', 'localhost', 'localhost:80', 'localhost:', 'docs.a-b.io', 'a-.com', '-a.com'],
  ...['a..com', 'a_b.com', 'x.c0', '127.0.0.1', '1.2.3', '[::1]', '[::1]:8080', '[::g]', 'example.org:8080', 'example.org:x'],
  ...['example.org:99999', 'user@example.org', 'u:p@example.org', 'a.b+c%d@example.org', '.a@example.org', 'a..b@example.org'],
  ...['a@b', '@example.org', 'a@b@example.org', 'readme.md', 'README.MDX', 'a.markdown', 'md', '.md', 'exämple.org', 'exa mple.org', ''],
  ...['παράδειγμα.gr', '例え.テスト', 'ｅｘａｍｐｌｅ．org', 'faß.de', '☃.net', 'אבג.com', 'a.рф', 'user@例え.jp'],
  ...['a.museum', `a.${'x'.repeat(63)}`, `a.${'x'.repeat(64)}`, 'example.org.', 'a%20b.org', 'a%2Db.org', 'folder/file', '.', '..'],
];
const REST = [
  ...['', '', '', '/', '/a/b', '/guide.md', '/guide.md#start', '#start', '?q=1', '?q=a.md', '/a b', '/"x"', '/<x>', '/\\', '\\a', ':a'],
  ...['/é', '/wiki/Name_(film)', '/x.mdx?y', '#a.md#b', '?subject=Hi there', '\u0007', '\u0085', '\u00a0', '/%zz', '/%E4%BD', '#', '?'],
];
const AROUND = ['', '', '', '', '', ' ', '\n', '\u3000', '\ufeff', '/', './', '../', '#', '?', '\\'];

export const address = (c) => c.pick(AROUND) + c.pick(SCHEMES) + c.pick(HOSTS) + c.pick(REST) + c.pick(AROUND.slice(0, 9));
