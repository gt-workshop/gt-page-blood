import { workspaceErrors as problems } from './errors';
import { createPortal } from 'react-dom';
import { panelWidth, type Panel } from '../editor/sidebar';
import { SidebarHandle } from '../editor/SidebarHandle';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
  useState,
} from 'react';
import { ExclamationTriangleIcon } from '@heroicons/react/16/solid';
import { CodeBracketIcon, DocumentTextIcon } from '@heroicons/react/24/solid';
import {
  ArrowUpRight,
  Check,
  ClipboardCopy,
  Clock,
  ChevronDown,
  FolderInput,
  History,
  Copy,
  Trash2,
  Upload,
  PenLine,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import { localDocuments as store, type PageDocument } from '../library/storage';
import { documentName } from '../library/documentName';
import { moveDocument, restoreOrder } from '../library/order';
import { moveToFolder, readFolders, type Folder } from '../library/folders';
import {
  copyMdx,
  documentFormat,
  documentVersion,
  download,
  isBlankDraft,
  makeDocument,
  starterDocs,
  readFile,
} from '../library/documents';
import Page, { type PageProps } from '../editor/Page';
import { Dropdown, Loading, useSidebarEntrance } from '../editor/Surfaces';
import type { Settings } from '../grading/document';
import { loadSettings } from '../library/settings';
import { useRevisions } from '../remix/useRevisions';
import { useRules } from '../remix/useRules';
import { editor } from '../editor/messages.en-US';
import { githubErrors, googleErrors, libraryErrors } from '../library/errors';
import { isDesktop } from '../library/platform';
import {
  formatMessage,
  locale,
  UserError,
  userMessage,
} from '../editor/locale';
import {
  workspace,
  gitAccount,
  gitSync,
  dialogTitles,
  updates,
  folders as folderText,
} from './messages.en-US';
import type { Mode } from './Dialog';
import { Library, OpeningWorkspace, Topbar } from './WorkspaceShell';
import { DocumentTree } from './DocumentTree';
import { FolderDialog } from './FolderDialog';
import {
  scheduleSaveStatus,
  useUnloadGuard,
  type SaveStatus,
} from './saveStatus';
import { Connections } from './Connections';
import { DownloadPage } from './DownloadPage';
import { useChatGPT, useChatGPTFixes } from './useChatGPT';
import { usePangram } from './usePangram';
import { pangram as pangramText } from '../library/messages.en-US';
import { GoogleDialogs } from './GoogleConnection';
import { ConnectionSetups } from './ConnectionSetup';
import {
  GoogleActions,
  GoogleDiscardDialog,
  GoogleFeedback,
  GoogleMenu,
  GoogleSetupLink,
} from './GoogleDocs';
import { GoogleComments } from './GoogleComments';
import { useGoogleDocs } from './useGoogleDocs';
import { createIntegrations } from '../library/integrations';
import { headingIndex } from '../editor/headings';
import { useFileMenu } from './fileMenu';
import { useDocumentLinks } from './useDocumentLinks';
import { DocumentLinkDialog } from './DocumentLinkDialog';
import { SettingsControl } from './SettingsDialog';
import { belongsTo, afterPush } from '../library/githubWorkspace';
import { gitHubSaveStatus, useGitHubSync } from './useGitHubSync';
import type { GitAction } from './GitHubDialogs';
import { ChatGPTMark, GitHubMark } from './BrandMarks';
import { highlightCode } from './highlightCode';
import { loadDialog, loadView } from './loadView';

const Dialog = loadDialog(async () => (await import('./Dialog')).Dialog);
const GitHubConnect = loadDialog(
  async () => (await import('./GitHubOpen')).GitHubConnect
);
const GitHubDialogs = loadDialog(
  async () => (await import('./GitHubDialogs')).GitHubDialogs
);
const GitHubProject = loadView(
  async () => (await import('./GitHubProject')).GitHubProject,
  (_, failure) => (
    <output className='project-feedback'>
      {failure && !failure.loading ? (
        <>
          {gitSync.loadFailed}{' '}
          <button type='button' className='link-button' onClick={failure.retry}>
            {workspace.retry}
          </button>
        </>
      ) : (
        <Loading>{gitSync.loading}</Loading>
      )}
    </output>
  )
);
const Frame = lazy(() => import('../remix/Frame'));
function preference<T>(name: string, fallback: T): T {
  try {
    return (
      JSON.parse(localStorage.getItem('gt-page-' + name) ?? 'null') ?? fallback
    );
  } catch {
    return fallback;
  }
}
function remember(name: string, value: unknown) {
  try {
    localStorage.setItem('gt-page-' + name, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
function outline(body: PageDocument['content']) {
  const headings: { title: string; level: number }[] = [];
  function visit(node: typeof body) {
    if (node.type === 'heading' || node.type === 'title')
      headings.push({
        title:
          node.content?.map((n: typeof body) => n.text).join('') ||
          workspace.untitledHeading,
        level: node.type === 'title' ? 1 : node.attrs?.level || 2,
      });
    else if (node.type !== 'paragraph' && node.type !== 'code_block')
      node.content?.forEach(visit);
  }
  visit(body);
  return headings;
}
function watchViewport(update: () => void) {
  window.addEventListener('resize', update);
  return () => window.removeEventListener('resize', update);
}

function usePanelWidth(panel: Panel, viewport: number) {
  const key = panel + '-width';
  const [saved, setSaved] = useState<unknown>(() => preference(key, null));
  function resize(value: number | null) {
    const next = value === null ? null : panelWidth(panel, viewport, value);
    setSaved(next);
    remember(key, next);
  }
  return [panelWidth(panel, viewport, saved), resize] as const;
}

type SaveState = { status: SaveStatus };

function SaveIndicator({
  status,
  destination,
  saved,
  pushing,
  failed,
}: SaveState & {
  destination?: string;
  saved?: string;
  pushing?: boolean;
  failed?: boolean;
}) {
  const [visible, show] = useState<SaveStatus>('saved');
  useLayoutEffect(
    () => scheduleSaveStatus(visible, status, show),
    [visible, status]
  );
  const label =
    visible === 'saved' && saved ? saved : workspace.status[visible];
  return (
    <output
      className='save-state local-state'
      title={destination ?? workspace.storage}
    >
      {visible === 'saved' && failed ? (
        <ExclamationTriangleIcon className='inline-icon' />
      ) : visible === 'saved' ? (
        <Check size={14} />
      ) : visible === 'saving' ? (
        <Clock size={14} />
      ) : (
        <ExclamationTriangleIcon className='inline-icon' />
      )}
      {visible === 'saving' || (visible === 'saved' && pushing) ? (
        <Loading>{label}</Loading>
      ) : (
        label
      )}
    </output>
  );
}

const narrow = () => window.innerWidth < 1080;

export function Workspace({
  replaceAddress,
}: {
  replaceAddress?: (href: string) => Promise<void>;
}) {
  const [statsSlot, setStatsSlot] = useState<HTMLDivElement | null>(null);
  const layout = useRef<HTMLDivElement>(null);
  const viewport = useSyncExternalStore(watchViewport, () => window.innerWidth);
  const [libraryWidth, resizeLibrary] = usePanelWidth('library', viewport);
  const [writingWidth, resizeWriting] = usePanelWidth('writing', viewport);
  const [docs, setDocs] = useState<PageDocument[]>([]);
  const manualOrder = useRef<string[] | null>(null);
  const [active, setActive] = useState('');
  const doc = docs.find((d) => d.id === active);
  const [saves, setSaves] = useState(() => new Map<string, SaveState>());
  useUnloadGuard(saves.size > 0);
  const [error, setError] = useState('');
  const [folders, setFolders] = useState<Folder[]>([]);
  const initialFolders = useRef(folders);
  useEffect(() => {
    if (
      folders !== initialFolders.current &&
      !remember('document-folders', folders)
    )
      setError(problems.folders);
  }, [folders]);
  const [copied, setCopied] = useState<{ id: string }>();
  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(undefined), 2000);
    return () => clearTimeout(timeout);
  }, [copied]);
  const [dialog, setDialog] = useState<{
    mode: Mode | 'move';
    id: string;
  }>();
  const [showSettings, setShowSettings] = useState(false);
  const [integrations] = useState(createIntegrations);
  const [login, setLogin] = useState<string>();
  const [gitAction, setGitAction] = useState<GitAction>();
  function closeGitHub() {
    setGitAction(undefined);
  }
  const dialogDoc = dialog && docs.find((d) => d.id === dialog.id);
  const [left, setLeft] = useState(
    () => !narrow() && preference('library', true)
  );
  const [panel, setPanel] = useState(
    () => window.innerWidth >= 900 && preference('writing', true)
  );
  const [settings, setSettings] = useState<Settings>(
    // Keep the earlier key so an older version of the app can still read it.
    () => loadSettings(preference('checks', null), preference('settings', null))
  );
  const [theme, setTheme] = useState(
    () => document.documentElement.dataset.theme || 'light'
  );
  const [jump, setJump] = useState<{ index: number }>();
  const [generation, reset] = useState(0);
  const enterLibrary = useSidebarEntrance(left);
  const { custom, saved, safe, undoAvailable, restore } = useRevisions(
    documentVersion,
    setError
  );
  const rules = useRules(safe, settings, setError);
  const chatGPTAccount = useChatGPT(safe);
  const suggestFixes = useChatGPTFixes(chatGPTAccount);
  const [showNotice, setShowNotice] = useState(true);
  const warning =
    error || (showNotice && saved && !custom && problems.oldEditor);
  const upload = useRef<HTMLInputElement>(null);
  // Batchable edits from a custom frame may arrive before React has re-rendered.
  const latest = useRef(doc);
  const libraryDocs = useRef(docs);
  useLayoutEffect(() => {
    latest.current = doc;
    libraryDocs.current = docs;
  }, [doc, docs]);
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1080px)');
    const tablet = window.matchMedia('(min-width: 900px)');
    const libraryMode = () => {
      // Closing the library would close a dialog opened from it.
      if (!document.querySelector('dialog:modal'))
        setLeft(desktop.matches && preference('library', true));
    };
    const writingMode = () =>
      setPanel(tablet.matches && preference('writing', true));
    desktop.addEventListener('change', libraryMode);
    tablet.addEventListener('change', writingMode);
    return () => {
      desktop.removeEventListener('change', libraryMode);
      tablet.removeEventListener('change', writingMode);
    };
  }, []);
  async function copyAsMdx(page: PageDocument) {
    try {
      await copyMdx(page);
      setError((message) => (message === problems.copyMdx ? '' : message));
      setCopied({ id: page.id });
    } catch (error) {
      setError(userMessage(error, problems.copyMdx));
    }
  }
  const open = useCallback((id: string) => {
    setGitAction(undefined);
    setActive(id);
    remember('active', id);
    setJump(undefined);
    setDialog(undefined);
    if (narrow()) setLeft(false);
  }, []);
  const google = useGoogleDocs(
    integrations.googleDocs,
    () => {
      setJump(undefined);
      setDialog(undefined);
      if (narrow()) setLeft(false);
    },
    (copy) => {
      setDocs((prev) => [copy, ...prev]);
      open(copy.id);
    }
  );
  const { file, leave: leaveGoogle } = google;
  const openLocal = useCallback(
    (id: string) => {
      leaveGoogle(() => open(id));
    },
    [leaveGoogle, open]
  );
  const visibleDoc = google.page ?? doc;
  const useCustomEditor = custom && !file && doc?.githubAccess !== 'private';
  const pangram = usePangram(
    safe,
    visibleDoc?.id + ':' + generation,
    useCustomEditor
      ? pangramText.custom
      : file && !file.metadata.canCopy
        ? pangramText.restricted
        : ''
  );
  useEffect(() => {
    let canceled = false;
    async function load() {
      let list = await store.list();
      if (!list.length && !canceled) {
        list = starterDocs();
        await Promise.all(list.map((d) => store.save(d)));
      }
      if (canceled) return;
      const order = preference<unknown>('document-order', null);
      if (Array.isArray(order)) {
        list = restoreOrder(list, order);
        manualOrder.current = list.map((item) => item.id);
      }
      const first = list[0];
      if (!first) throw new UserError(problems.starter);
      initialFolders.current = readFolders(
        preference('document-folders', null),
        list
      );
      setFolders(initialFolders.current);
      setDocs(list);
      const saved = preference('active', '');
      setActive(list.some((d) => d.id === saved) ? saved : first.id);
    }
    load().catch((e: unknown) => {
      if (!canceled) setError(userMessage(e, libraryErrors.access));
    });
    return () => {
      canceled = true;
    };
  }, []);
  // A first drop can change folders without changing the global file order.
  useEffect(() => {
    const order = manualOrder.current;
    if (
      !order ||
      (order.length === docs.length &&
        docs.every((item, i) => item.id === order[i]))
    )
      return;
    manualOrder.current = docs.map((item) => item.id);
    if (!remember('document-order', manualOrder.current))
      setError(problems.order);
  }, [docs, folders]);
  const reorder = useCallback(
    (id: string, to: number) => {
      manualOrder.current ??= [];
      remember('active', active);
      setDocs((prev) => moveDocument(prev, id, to));
    },
    [active]
  );
  const title = google.page?.title ?? (doc ? documentName(doc) : '');
  useEffect(() => {
    if (title) document.title = formatMessage(workspace.pageTitle, { title });
  }, [title]);
  const setStatus = useCallback(
    (id: string, status: SaveStatus, write?: SaveState) => {
      const entry = { status };
      setSaves((prev) => {
        // A newer edit or deletion supersedes this write for this document.
        if (write && prev.get(id) !== write) return prev;
        const next = new Map(prev);
        if (status === 'saved') next.delete(id);
        else next.set(id, entry);
        return next;
      });
      return entry;
    },
    []
  );
  const save = useCallback(
    (d: PageDocument) => {
      const write = setStatus(d.id, 'saving');
      store
        .save(d)
        .then(() => setStatus(d.id, 'saved', write))
        .catch((e) => {
          setError(userMessage(e, problems.save));
          setStatus(d.id, 'unsaved', write);
        });
    },
    [setStatus]
  );
  const add = useCallback(
    (d: PageDocument, path = '') => {
      leaveGoogle(() => {
        if (path) setFolders((prev) => moveToFolder(prev, d.id, path));
        setDocs((prev) => [d, ...prev]);
        open(d.id);
        save(d);
      });
    },
    [leaveGoogle, open, save]
  );
  const links = useDocumentLinks(
    integrations,
    docs,
    doc,
    google.busy || !!dialog || !!gitAction,
    open,
    add,
    google.opened,
    (target, hash) => {
      const titles = outline(target.content).map((heading) => heading.title);
      const index = headingIndex(titles, hash);
      if (index >= 0) setJump({ index });
    },
    replaceAddress
  );
  const sync = useGitHubSync(docs, !!gitAction || !!dialog, (edits) => {
    const updates = new Map<string, PageDocument>();
    for (const edit of edits) {
      const draft =
        latest.current?.id === edit.id
          ? latest.current
          : docs.find((d) => d.id === edit.id);
      if (!draft || draft.githubSource !== edit.original) continue;
      const next = afterPush(draft, edit);
      if (latest.current?.id === next.id) latest.current = next;
      updates.set(next.id, next);
      save(next);
    }
    setDocs((prev) => prev.map((d) => updates.get(d.id) ?? d));
  });
  useLayoutEffect(() => {
    integrations.github.setProject(sync.workspace, sync.paths);
  }, [integrations, sync.workspace, sync.paths]);
  function signedIn(name?: string) {
    const target = sync.connect(name);
    integrations.github.setLogin(name);
    setLogin(name);
    // The writer may have started another task during browser sign-in.
    if (name && document.querySelector('dialog:modal')) return closeGitHub();
    if (name && gitAction === 'link') {
      closeGitHub();
      links.retryGitHub();
    } else if (target?.project && gitAction === 'open') closeGitHub();
  }
  function disconnectGitHub() {
    closeGitHub();
    signedIn();
    void import('../library/githubAccount')
      .then(({ githubRequest }) => githubRequest({ action: 'disconnect' }))
      .catch(() => setError(problems.disconnectGitHub));
  }
  function importDocument(file: File) {
    readFile(file)
      .then(add)
      .catch(() => setError(problems.import));
  }
  useFileMenu((command) => {
    if (
      !doc ||
      google.busy ||
      gitAction ||
      links.loading ||
      document.querySelector('dialog:modal')
    )
      return;
    if (command.type === 'new') add(makeDocument());
    else importDocument(new File([command.text], command.name));
  });
  const github = links.active?.provider === 'github' ? links.active : undefined;
  function update(
    change: Partial<
      Pick<PageDocument, 'content' | 'title' | 'githubSource' | 'githubDirty'>
    >,
    target = doc
  ) {
    if (!target) return;
    const next = {
      ...(latest.current?.id === target.id ? latest.current : target),
      ...(change.content && target.githubTarget ? { githubDirty: true } : {}),
      ...change,
      updatedAt: Date.now(),
    };
    if (target.id === active) latest.current = next;
    setDocs((prev) => prev.map((d) => (d.id === target.id ? next : d)));
    save(next);
  }
  async function openLatest(content: PageDocument['content'], source: string) {
    if (!doc) return;
    const copy = {
      ...makeDocument(
        formatMessage(workspace.copyTitle, { title }),
        doc.content
      ),
      githubAccess: doc.githubAccess,
      importFormat: doc.importFormat,
    };
    await store.save(copy);
    setDocs((prev) => [copy, ...prev]);
    update({ content, githubSource: source, githubDirty: false });
    sync.clear();
    reset((n) => n + 1);
    closeGitHub();
  }
  const remove = useCallback(
    async (id: string, mode: 'blank' | 'confirmed') => {
      const list = libraryDocs.current;
      const next = list.find((d) => d.id !== id) ?? makeDocument();
      const result = await store.remove(
        id,
        mode,
        list.length === 1 ? next : undefined
      );
      if (result === 'changed') throw new UserError(libraryErrors.draftChanged);
      if (result === 'confirm') {
        setDialog({ mode: 'delete', id });
        return;
      }
      setStatus(id, 'saved');
      setFolders((prev) =>
        prev.some((folder) => folder.files.includes(id))
          ? moveToFolder(prev, id, '')
          : prev
      );
      setDocs((prev) => {
        const remaining = prev.filter((d) => d.id !== id);
        return remaining.length ? remaining : [next];
      });
      if (latest.current?.id === id) open(next.id);
      else if (mode === 'confirmed') setDialog(undefined);
    },
    [open, setStatus]
  );
  const deletingBlank = useRef(false);
  const requestDocument = useCallback(
    (mode: 'delete' | 'rename', id: string) => {
      const target =
        latest.current?.id === id
          ? latest.current
          : libraryDocs.current.find((d) => d.id === id);
      if (!target) return;
      if (mode === 'rename' || !isBlankDraft(target)) {
        setDialog({ mode, id });
        return;
      }
      // Without a modal, a second click can arrive before the list updates.
      if (deletingBlank.current) return;
      deletingBlank.current = true;
      remove(id, 'blank')
        .catch((e) => setError(userMessage(e, libraryErrors.access)))
        .finally(() => {
          deletingBlank.current = false;
        });
    },
    [remove]
  );
  function togglePanel(show: boolean) {
    if (google.comments) google.toggleComments(false);
    setPanel(show);
    if (!narrow()) remember('writing', show);
  }
  function toggleTheme() {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('gt-page-theme', next);
    } catch {
      setError(problems.theme);
    }
  }
  function changeSettings({ target, disabled }: Settings) {
    const next = { target, disabled };
    setSettings(next);
    if (!remember('checks', next)) setError(problems.rules);
  }
  const visibleBody = left ? visibleDoc?.content : undefined;
  const headings = useMemo(
    () => (visibleBody ? outline(visibleBody) : []),
    [visibleBody]
  );
  const { prompt } = links;
  const linkFeedback = prompt ? (
    <DocumentLinkDialog prompt={prompt} close={links.cancel} />
  ) : links.loading ? (
    <output className='warning'>
      <Loading>{links.loading}</Loading>{' '}
      <button type='button' onClick={links.cancel}>
        {editor.cancel}
      </button>
    </output>
  ) : links.error ? (
    <div className='warning' role='alert'>
      {links.error} {links.error === googleErrors.setup && <GoogleSetupLink />}
      {links.error === githubErrors.missing &&
        (isDesktop ? (
          <button
            type='button'
            onClick={() => {
              links.dismiss();
              setGitAction(login ? 'open' : 'link');
            }}
          >
            {login ? gitAccount.open : gitAccount.connect}
          </button>
        ) : (
          <DownloadPage variant='inline' />
        ))}
      <button type='button' onClick={links.dismiss}>
        {workspace.dismiss}
      </button>
    </div>
  ) : null;
  if (!doc || links.starting) {
    if (!error)
      return (
        <>
          <OpeningWorkspace safe={safe} />
          {linkFeedback}
        </>
      );
    return (
      <div className='startup-error' role='alert'>
        {error}
      </div>
    );
  }
  const tracked = belongsTo(doc, sync.workspace);
  const format = documentFormat(doc, github?.name);
  const current = google.page ?? doc;
  const pageProps: PageProps = {
    doc: current,
    highlightCode,
    onChange: file
      ? ({ content }) => {
          if (content) {
            google.setError('');
            google.session.edit(content);
          }
        }
      : update,
    linked: file && {
      source: file.merged ?? file.tab.content,
      discards: google.discards,
      details: file.tab.details,
      highlight: google.highlight,
      busy: !!google.busy && !!google.editable,
      readOnly: !google.editable || !!google.busy,
      canCopy: file.metadata.canCopy,
      onComment: (id) => google.toggleComments(true, id),
      anchor: google.anchor,
      onCommentSelection: google.onCommentSelection,
      onNewComment: google.canComment ? google.addComment : undefined,
      commentQuotes: google.quotes,
    },
    panel: panel && !google.comments,
    onPanel: togglePanel,
    writingWidth,
    onWritingWidth: resizeWriting,
    settings: rules.settings,
    runRules: rules.run,
    onSettings: changeSettings,
    jump,
  };
  const key = current.id + ':' + generation;
  return (
    <div
      className='workspace'
      ref={layout}
      style={
        {
          '--library-width': libraryWidth + 'px',
        } as CSSProperties
      }
    >
      <Topbar
        onRefresh={() => window.location.reload()}
        onLibrary={() => {
          setLeft(!left);
          if (!narrow()) remember('library', !left);
        }}
        onHistory={() => setDialog({ mode: 'history', id: doc.id })}
        onWriting={() => togglePanel(google.comments || !panel)}
        writing={panel && !google.comments}
        statsRef={setStatsSlot}
        actions={file ? <GoogleActions google={google} /> : null}
      >
        {file ? (
          <GoogleMenu google={google} />
        ) : (
          <>
            <Dropdown
              className='file-menu'
              trigger={
                <>
                  <span className='ellipsis'>{title}</span>
                  {format && <small>{workspace[format]}</small>}
                  <ChevronDown size={14} />
                </>
              }
            >
              <button
                type='button'
                onClick={() => setDialog({ mode: 'rename', id: doc.id })}
              >
                <PenLine />
                {workspace.rename}
              </button>
              {folders.length > 0 && (
                <button
                  type='button'
                  onClick={() => setDialog({ mode: 'move', id: doc.id })}
                >
                  <FolderInput />
                  {folderText.move}
                </button>
              )}
              <button
                type='button'
                onClick={() =>
                  add(
                    {
                      ...makeDocument(
                        formatMessage(workspace.copyTitle, { title }),
                        doc.content
                      ),
                      importFormat: format,
                      githubAccess: doc.githubAccess,
                    },
                    folders.find((folder) => folder.files.includes(doc.id))
                      ?.path
                  )
                }
              >
                <Copy />
                {workspace.duplicate}
              </button>
              <hr />
              <button type='button' onClick={() => upload.current?.click()}>
                <Upload />
                {workspace.importDocument}
              </button>
              {isDesktop && sync.workspace && !doc.githubTarget && (
                <button
                  type='button'
                  onClick={() => setGitAction('copy')}
                  disabled={sync.pushing}
                >
                  <GitHubMark />
                  {gitSync.copy}
                </button>
              )}
              {isDesktop && doc.githubTarget && (
                <>
                  <button
                    type='button'
                    disabled={sync.pushing}
                    title={
                      !tracked ? gitSync.inactive : doc.githubTarget.branch
                    }
                    onClick={() => setGitAction(tracked ? 'review' : 'resume')}
                  >
                    <GitHubMark />
                    {tracked
                      ? gitSync.review
                      : login
                        ? gitSync.other
                        : gitAccount.connect}
                  </button>
                  {tracked && (
                    <button
                      type='button'
                      disabled={sync.pushing}
                      onClick={() => setGitAction('refresh')}
                    >
                      <RotateCcw />
                      {gitSync.refresh}
                    </button>
                  )}
                </>
              )}
              {github && isDesktop && !doc.githubTarget && (
                <button type='button' onClick={() => setGitAction('commit')}>
                  <GitHubMark />
                  {login ? gitAccount.commit : gitAccount.connect}
                </button>
              )}
              {github &&
                (!doc.githubTarget ||
                  (doc.githubSource !== undefined &&
                    !(tracked && sync.workspace?.base))) && (
                  <button
                    type='button'
                    onClick={() =>
                      window.open(github.url, '_blank', 'noopener,noreferrer')
                    }
                  >
                    <GitHubMark />
                    {workspace.viewGithub}
                    <ArrowUpRight />
                  </button>
                )}
              <button type='button' onClick={() => void copyAsMdx(doc)}>
                <ClipboardCopy />
                {workspace.copyMdx}
              </button>
              <button
                type='button'
                onClick={() =>
                  download(doc, 'mdx').catch((error: unknown) =>
                    setError(userMessage(error, problems.download))
                  )
                }
              >
                <CodeBracketIcon />
                {workspace.downloadMdx}
              </button>
              <button
                type='button'
                onClick={() =>
                  download(doc, 'md').catch((error: unknown) =>
                    setError(userMessage(error, problems.download))
                  )
                }
              >
                <DocumentTextIcon />
                {workspace.downloadMarkdown}
              </button>
              <hr />
              <button
                type='button'
                onClick={() => setDialog({ mode: 'history', id: doc.id })}
              >
                <History />
                {dialogTitles.history}
              </button>
              {undoAvailable && (
                <button type='button' onClick={() => restore('undo')}>
                  <Undo2 />
                  {workspace.undoEditor}
                </button>
              )}
              {saved && (
                <button type='button' onClick={() => restore('reset')}>
                  <RotateCcw />
                  {workspace.restore}
                </button>
              )}
              <hr />
              <button
                type='button'
                className='danger'
                onClick={() => requestDocument('delete', doc.id)}
              >
                <Trash2 />
                {editor.delete}
              </button>
            </Dropdown>
            <input
              ref={upload}
              type='file'
              accept='.txt,.json,.md,.markdown,.mdx'
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) importDocument(file);
                e.target.value = '';
              }}
            />
            <SaveIndicator
              key={doc.id}
              status={saves.get(doc.id)?.status ?? 'saved'}
              {...gitHubSaveStatus(doc, sync)}
            />
          </>
        )}
      </Topbar>
      <GoogleFeedback google={google} />
      {isDesktop && gitAction && !login && (
        <GitHubConnect close={closeGitHub} connected={signedIn} />
      )}
      <div className='body'>
        {left && (
          <>
            <button
              type='button'
              aria-label={workspace.closeLibrary}
              className='scrim'
              onClick={() => setLeft(false)}
            />
            <Library
              enter={enterLibrary}
              repository={
                isDesktop && sync.workspace?.project && sync.showProject ? (
                  <GitHubProject
                    key={sync.workspace.branch}
                    workspace={sync.workspace}
                    sync={sync}
                    docs={docs}
                    active={file ? undefined : doc}
                    add={add}
                    resume={openLocal}
                    go={setGitAction}
                  />
                ) : undefined
              }
              onNew={() => add(makeDocument())}
              theme={theme}
              onTheme={toggleTheme}
              onSettings={() => setShowSettings(true)}
            >
              <Connections
                google={google}
                github={{
                  login,
                  sync,
                  go: setGitAction,
                }}
                account={chatGPTAccount}
                pangram={pangram.controls}
                safe={safe}
              />
              <DocumentTree
                docs={docs}
                active={file ? '' : active}
                google={file ? google : undefined}
                open={openLocal}
                add={add}
                request={requestDocument}
                reorder={reorder}
                folders={folders}
                saveFolders={setFolders}
              />
              {headings.length > 0 && (
                <nav className='outline'>
                  <h2>{workspace.outline}</h2>
                  {headings.map(({ title: label, level }, i) => (
                    <button
                      type='button'
                      className={jump?.index === i ? 'selected' : ''}
                      style={{
                        paddingLeft: 13 + Math.max(0, level - 2) * 10,
                      }}
                      key={i}
                      onClick={() => {
                        setJump({ index: i });
                        if (narrow()) setLeft(false);
                      }}
                    >
                      <span className='ellipsis'>{label}</span>
                    </button>
                  ))}
                </nav>
              )}
            </Library>
          </>
        )}
        {left && (
          <SidebarHandle
            panel='library'
            width={libraryWidth}
            layout={layout}
            onResize={resizeLibrary}
          />
        )}
        <div className='real-page'>
          {useCustomEditor ? (
            <Suspense fallback={null}>
              <Frame
                key={key + custom.id}
                {...pageProps}
                theme={theme}
                build={custom}
                onReady={() => {}}
                onError={setError}
              />
            </Suspense>
          ) : (
            <Page
              key={key}
              {...pageProps}
              suggestFixes={suggestFixes}
              fixIcon={<ChatGPTMark />}
              externalCheck={pangram.check}
              externalProgress={pangram.progress}
              onPasteUrl={file ? undefined : links.onPasteUrl}
              onOpenLink={file ? undefined : links.onOpenLink}
              renderStats={(stats) =>
                statsSlot && createPortal(stats, statsSlot)
              }
            />
          )}
        </div>
        {google.comments && (
          <GoogleComments key={file?.doc.id} google={google} />
        )}
      </div>
      <SettingsControl
        open={showSettings}
        setOpen={setShowSettings}
        toolbar={statsSlot}
        restartBlocked={
          google.unsent
            ? updates.commentFirst
            : saves.size || file?.draft || google.saving || google.busy
              ? updates.saveFirst
              : sync.pushing
                ? updates.pushing
                : undefined
        }
      />
      <GoogleDialogs google={google} />
      <ConnectionSetups chatgpt={chatGPTAccount} pangram={pangram.controls} />
      {isDesktop && gitAction && login && (
        <GitHubDialogs
          action={gitAction}
          login={login}
          go={setGitAction}
          sync={sync}
          close={closeGitHub}
          disconnect={disconnectGitHub}
          doc={doc}
          docs={docs}
          add={add}
          resume={openLocal}
          refresh={(next) => {
            setDocs((prev) => prev.map((d) => (d.id === next.id ? next : d)));
            save(next);
            if (next.id === active) reset((n) => n + 1);
          }}
          committed={(text) => update({ githubSource: text })}
          openLatest={openLatest}
        />
      )}
      {google.confirmDiscard && (
        <GoogleDiscardDialog
          title={title}
          close={() => google.setConfirmDiscard(false)}
          submit={google.discard}
        />
      )}
      {dialogDoc && dialog.mode === 'move' && (
        <FolderDialog
          action={{
            mode: 'move',
            path:
              folders.find(({ files }) => files.includes(dialogDoc.id))?.path ??
              '',
            file: { id: dialogDoc.id, title: documentName(dialogDoc) },
          }}
          folders={folders.toSorted((a, b) =>
            a.path.localeCompare(b.path, locale, { numeric: true })
          )}
          close={() => setDialog(undefined)}
          save={setFolders}
          move={(id, path) => {
            setFolders((prev) => moveToFolder(prev, id, path));
            setDialog(undefined);
          }}
        />
      )}
      {dialog && dialogDoc && dialog.mode !== 'move' && (
        <Dialog
          mode={dialog.mode}
          doc={dialogDoc}
          close={() => setDialog(undefined)}
          remove={() => remove(dialogDoc.id, 'confirmed')}
          apply={(patch) => {
            update(patch, dialogDoc);
            // Renaming a file leaves the editor's selection and undo history intact.
            if (patch.content) reset((n) => n + 1);
            setDialog(undefined);
          }}
        />
      )}
      {!warning &&
        !file &&
        (linkFeedback ??
          (copied?.id === doc.id && (
            <output className='warning'>{workspace.copiedMdx}</output>
          )))}
      {warning && (
        <div className='warning' role='alert'>
          {warning}{' '}
          {custom && (
            <button
              type='button'
              onClick={() => {
                restore('reset');
                setError('');
              }}
            >
              {workspace.restore}
            </button>
          )}
          <button
            type='button'
            onClick={() => (error ? setError('') : setShowNotice(false))}
          >
            {workspace.dismiss}
          </button>
        </div>
      )}
    </div>
  );
}
