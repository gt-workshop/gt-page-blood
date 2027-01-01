// What a person has on their computer before a scene begins, as the native app keeps it: settings, documents, and checks of
// their own.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Writes it into a new folder. */
export function makeHome(folder, { stored, theme }) {
  const documents = join(folder, 'documents');
  mkdirSync(join(documents, 'versions'), { recursive: true });
  const settings = {
    ...(theme && { theme }),
    ...Object.fromEntries(
      Object.entries(stored?.settings ?? {}).map(([name, value]) => [
        name,
        name === 'theme' ? value : JSON.stringify(value),
      ])
    ),
    ...Object.fromEntries(
      Object.entries(stored?.raw ?? {}).map(([name, value]) => [
        name.replace(/^gt-page-/, ''),
        value,
      ])
    ),
  };
  writeFileSync(
    join(folder, 'settings.jsonl'),
    Object.entries(settings)
      .map((line) => `${JSON.stringify(line)}\n`)
      .join('')
  );
  for (const one of stored?.documents ?? [])
    writeFileSync(join(documents, `${one.id}.json`), JSON.stringify(one));
  if (stored?.rules) {
    mkdirSync(join(folder, 'files'));
    // The app keeps them by their ids, as the database of a browser does.
    writeFileSync(
      join(folder, 'files', 'rules.json'),
      JSON.stringify(stored.rules.toSorted((a, b) => (a.id < b.id ? -1 : 1)))
    );
  }
  const versions = Map.groupBy(stored?.versions ?? [], ({ id }) => id);
  for (const [id, all] of versions)
    writeFileSync(
      join(documents, 'versions', `${id}.jsonl`),
      all
        .toSorted((a, b) => a.updatedAt - b.updatedAt)
        .map((one) => `${JSON.stringify(one)}\n`)
        .join('')
    );
}
