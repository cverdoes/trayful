// Rules and player aids: Markdown files of a project, which players read at the table.

/** A rules document or player aid, as loaded: its file, its title and its text. */
export interface RulesDoc {
  /** Path in the project folder, such as `rules/turn-summary.md`. */
  file: string;
  /** The text of its first `#` heading, or the file's name without `.md`. */
  title: string;
  text: string;
}

/** Where a project's rules are when its manifest names none. */
export const RULES_PATTERN = 'rules/*.md';

/** A rules document's title: its first level-one heading, or else its file name. */
export function rulesTitle(text: string, file: string): string {
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('# ')) continue;
    const heading = trimmed.slice(2).trim();
    if (heading) return heading;
  }
  return (file.split('/').pop() ?? file).replace(/\.md$/i, '');
}
