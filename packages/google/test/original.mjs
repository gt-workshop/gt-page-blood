// All that the original shows of Google Docs around the document, with its hook, put together for Node from its own files.
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { install } from './browser.mjs';

const workspace = realpathSync(
  fileURLToPath(new URL('../../../apps/page/src/workspace', import.meta.url))
);
const { build } = createRequire(join(workspace, 'Workspace.tsx'))('esbuild');
const dir = mkdtempSync(join(tmpdir(), 'google-screens-'));
after(() => rmSync(dir, { recursive: true }));

/**
 * Puts the parts where Workspace.tsx has them, with what it does about them. `page` hears what comes of it, and can have an
 * `Editor` for the document and say which one of this computer is open.
 */
const SCREENS = `
import { createRoot } from 'react-dom/client';
import * as react from 'react';
import * as state from 'prosemirror-state';
import * as history from 'prosemirror-history';
import { autoLink } from '../editor/autolink';
import * as linked from '../editor/linked';
import { schema } from '../editor/schema';
import { UserError } from '../editor/locale';
import { GoogleClient } from '../library/googleClient';
import { createGoogleIntegration } from '../library/googleIntegration';
import { libraryErrors } from '../library/errors';
import { localDocuments } from '../library/storage';
import { DocumentLinkDialog } from './DocumentLinkDialog';
import { driveErrors } from './errors';
import { GoogleComments } from './GoogleComments';
import { GoogleConnection, GoogleDialogs } from './GoogleConnection';
import { GoogleActions, GoogleDiscardDialog, GoogleFeedback, GoogleMenu, GoogleTabs } from './GoogleDocs';
import { useDocumentLinks } from './useDocumentLinks';
import { useGoogleDocs } from './useGoogleDocs';
export { autoLink, driveErrors, GoogleClient, history, libraryErrors, linked, localDocuments, react, schema, state, UserError };

const local = { id: 'local' };
function Screens({ integration, page }) {
  const google = useGoogleDocs(integration, page.onOpen, page.onCopy);
  const integrations = { resolve: integration.resolve, current: () => undefined, follow: () => undefined };
  const links = useDocumentLinks(integrations, [], page.local ?? local, google.busy || page.isCovered, () => {}, () => {}, google.opened, () => {});
  Object.assign(page, { google, links });
  const { file } = google;
  const { Editor } = page;
  return (
    <>
      {Editor && file && <Editor google={google} />}
      <div id='row'><GoogleConnection google={google} /></div>
      <div id='menu'>{file && <GoogleMenu google={google} />}</div>
      <div id='actions'>{file && <GoogleActions google={google} />}</div>
      <div id='feedback'><GoogleFeedback google={google} /></div>
      <div id='tabs'>{file && <GoogleTabs google={google} />}</div>
      <div id='comments'>{google.comments && <GoogleComments key={file?.doc.id} google={google} />}</div>
      <div id='dialogs'><GoogleDialogs google={google} /></div>
      <div id='link'>{links.prompt && <DocumentLinkDialog prompt={links.prompt} close={links.cancel} />}</div>
      <div id='discard'>
        {google.confirmDiscard && (
          <GoogleDiscardDialog title={google.page?.title ?? ''} close={() => google.setConfirmDiscard(false)} submit={google.discard} />
        )}
      </div>
    </>
  );
}
export function show(root, client, page) {
  const integration = createGoogleIntegration(client);
  const app = createRoot(root);
  const draw = () => app.render(<Screens integration={integration} page={page} />);
  draw();
  return { integration, draw, end: () => app.unmount() };
}
`;

/** The original for the app or for the website. */
export async function load(isApp) {
  install();
  const outfile = join(dir, `${isApp ? 'app' : 'website'}.mjs`);
  await build({
    outfile,
    stdin: {
      contents: SCREENS,
      resolveDir: workspace,
      sourcefile: join(workspace, 'test.tsx'),
      loader: 'tsx',
    },
    bundle: true,
    format: 'esm',
    platform: 'browser',
    jsx: 'automatic',
    logLevel: 'error',
    loader: {
      '.css': 'empty',
      '.svg': 'dataurl',
      '.png': 'dataurl',
      '.webp': 'dataurl',
    },
    define: {
      'process.env.NODE_ENV': '"production"',
      'import.meta.env': JSON.stringify(
        isApp ? { GT_PAGE_DESKTOP: 'true' } : {}
      ),
    },
  });
  location.origin = isApp ? 'gtpage://app' : 'http://localhost';
  return import(pathToFileURL(outfile).href);
}
