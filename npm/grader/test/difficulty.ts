import {
  defaultPlugins,
  sentenceDifficulty,
  type DifficultyOptions,
} from 'gt-grader/plugins';

// Keep the English plugins in their default order when varying only difficulty.
export function withDifficulty(options: DifficultyOptions) {
  const difficulty = sentenceDifficulty(options);
  return defaultPlugins.map((plugin) =>
    plugin.name === difficulty.name ? difficulty : plugin
  );
}
