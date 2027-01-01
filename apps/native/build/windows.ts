/** What Windows knows about the program: its icon, its name and its version, and that it wants the dialogs of today. */
import { readFileSync, writeFileSync } from 'node:fs';
import { Data, NtExecutable, NtExecutableResource, Resource } from 'resedit';
import { AUTHOR, NAME, VERSION } from './about.ts';

/** The numbers that Windows has for these. */
const VERSION_INFO = 16;
const MANIFEST = 24;
const ENGLISH = { lang: 0x409, codepage: 1200 };

/** The library with the buttons and the dialogs. Without this, a program gets one from the time of Windows 2000. */
const DIALOGS = `  <dependency>
    <dependentAssembly>
      <assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*"/>
    </dependentAssembly>
  </dependency>
`;

/** Writes all of this into a program that Blood has built, with the same words as in the original. */
export function describeProgram(path: string, icon: string) {
  const program = NtExecutable.from(readFileSync(path));
  const resources = NtExecutableResource.from(program);
  const entries = resources.entries.filter(({ type }) => type !== VERSION_INFO);
  resources.entries = entries;

  const version = Resource.VersionInfo.createEmpty();
  version.lang = ENGLISH.lang;
  version.setFileVersion(VERSION, ENGLISH.lang);
  version.setProductVersion(VERSION, ENGLISH.lang);
  version.setStringValues(ENGLISH, {
    CompanyName: AUTHOR,
    FileDescription: NAME,
    FileVersion: VERSION,
    InternalName: NAME,
    LegalCopyright: `Copyright © ${new Date().getFullYear()} ${AUTHOR}`,
    OriginalFilename: '',
    ProductName: NAME,
  });
  version.outputToResourceEntries(entries);

  // The window takes its icon from the first one.
  const pictures = Data.IconFile.from(readFileSync(icon)).icons;
  Resource.IconGroupEntry.replaceIconsForResource(
    entries,
    1,
    ENGLISH.lang,
    pictures.map(({ data }) => data)
  );

  for (const entry of entries) {
    if (entry.type !== MANIFEST) continue;
    const text = Buffer.from(entry.bin).toString();
    const all = text.replace('</assembly>', `${DIALOGS}</assembly>`);
    entry.bin = Uint8Array.from(Buffer.from(all)).buffer;
  }
  resources.outputResource(program);
  writeFileSync(path, Buffer.from(program.generate()));
}
