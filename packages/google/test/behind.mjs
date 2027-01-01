// Where the original goes back to the text from before a save.

/**
 * Whether the original's list of tabs still has the text from before its last save, without knowing that it has to read the
 * document again. It has that text until it does, and throwing the edits away makes it forget. Then it looks there for the
 * text that a comment quotes, and shows it when somebody chooses the tab once more. Ours takes what was saved.
 */
export function isBehind(session) {
  const { file } = session.snapshot();
  const listed = file?.doc.tabs.find((tab) => tab.id === file.tab.id);
  return (
    !file?.pendingWrite &&
    JSON.stringify(listed?.content) !== JSON.stringify(file?.tab.content)
  );
}
