// Explains a save the server refused because it would break the project: what is wrong, and where.
import { choose } from '../ui/dialogs';
import type { Refused, SaveProblem } from './api';

/** More problems than this are summed up in one last line, so the dialog stays short. */
const MOST_SHOWN = 8;

/**
 * The problems as short lines, one per kind of problem with the places it was found,
 * such as `Missing value for field "season" in inventory.yaml (lines 7 and 13).`
 */
export function problemLines(problems: readonly SaveProblem[]): string[] {
  const byMessage = new Map<string, SaveProblem[]>();
  for (const problem of problems) {
    byMessage.set(problem.message, [...(byMessage.get(problem.message) ?? []), problem]);
  }
  const lines = [...byMessage].map(
    ([message, found]) => `${message.replace(/\.$/, '')} in ${places(found)}.`,
  );
  if (lines.length <= MOST_SHOWN) return lines;
  const more = lines.length - MOST_SHOWN + 1;
  return [...lines.slice(0, MOST_SHOWN - 1), `And ${more} more problems.`];
}

/** The files a problem was found in, each with its lines: `a.csv (lines 2, 3 and 4) and b.yaml`. */
function places(found: readonly SaveProblem[]): string {
  const linesByFile = new Map<string, number[]>();
  for (const { file, line } of found) {
    const lines = linesByFile.get(file) ?? [];
    if (line !== undefined) lines.push(line);
    linesByFile.set(file, lines);
  }
  return listed(
    [...linesByFile].map(([file, lines]) => {
      if (lines.length === 0) return file;
      return `${file} (${lines.length === 1 ? 'line' : 'lines'} ${listed(lines.map(String))})`;
    }),
  );
}

/** `a`, `a and b`, `a, b and c`. */
function listed(items: readonly string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** A refusal's own words, without the list of problems the server put under them. */
export function refusalSummary(message: string): string {
  const lines = message.split('\n');
  const own = lines.filter((line) => !line.startsWith(' ')).join(' ');
  return own.replace(/:$/, '.');
}

/** The lines a refusal lists under its own words, for one that gives no problems apart. */
export function listedUnder(message: string): string[] {
  return message
    .split('\n')
    .filter((line) => line.startsWith(' '))
    .map((line) => line.trim());
}

/**
 * Shows why a save was refused, in a dialog. Gives true when the person chose to undo
 * their last change, which is usually the one that broke it.
 */
export async function explainRefusal(refusal: Refused): Promise<boolean> {
  const listedProblems = refusal.problems
    ? problemLines(refusal.problems)
    : listedUnder(refusal.message);
  const answer = await choose({
    title: 'This change was not saved',
    facts: listedProblems,
    text: `${refusalSummary(refusal.message)} Your change is kept here in the designer, but not in the project's files. Undo it, or fix what is listed; your next change saves it.`,
    options: [
      { value: 'undo', label: 'Undo the last change' },
      { value: 'ok', label: 'OK', variant: 'primary' },
    ],
  });
  return answer === 'undo';
}
