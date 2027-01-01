import { Grader, type GradingSession } from 'gt-grader';
import {
  adverb,
  defaultDifficulty,
  defaultPlugins,
  sentenceDifficulty,
} from 'gt-grader/plugins';
import type {
  GradeRequest,
  GradeResponse,
  Report,
  Request,
  Settings,
} from './document.ts';
import { mapReport } from './projection.ts';

function createGrader({ disabled, target }: Settings) {
  // The default grader runs English rules together over the same tokens.
  if (
    disabled.length === 1 &&
    disabled[0] === 'english.adverb' &&
    target.hard === defaultDifficulty.hard &&
    target.veryHard === defaultDifficulty.veryHard
  )
    return new Grader();

  const plugins = [...defaultPlugins, adverb()].filter(
    (plugin) =>
      plugin.name !== 'difficulty' &&
      !disabled.includes(`${plugin.namespace}.${plugin.name}`)
  );
  if (
    !disabled.includes('difficulty.hard') ||
    !disabled.includes('difficulty.veryHard')
  )
    plugins.unshift(sentenceDifficulty(target));
  return new Grader({ plugins });
}

export function analyze({ snapshot, settings }: Request): Report {
  return mapReport(
    snapshot,
    settings,
    createGrader(settings).grade(snapshot.text, { opaque: snapshot.opaque })
  );
}

/** Shared by the worker and the in-page fallback. */
export function createAnalyzer(
  send: (reply: GradeResponse) => void,
  open: (settings: Settings) => GradingSession = (settings) =>
    createGrader(settings).createSession()
) {
  let session: GradingSession | undefined;
  let id = 0;
  function dispose() {
    session?.dispose();
    session = undefined;
  }
  return {
    update(request: GradeRequest) {
      id = request.id;
      if ('edit' in request) {
        session!.apply(request.edit);
        return;
      }
      const { text, opaque } = request;
      if ('settings' in request) {
        dispose();
        session = open(request.settings);
        session.subscribe(({ result }) => send({ id, result }));
      }
      session!.update(text, { opaque });
    },
    dispose,
  };
}
