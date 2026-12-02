/** What the activity line shows: who did what, and when it arrived. */
export interface ShownActivity {
  text: string;
  name: string;
  agent: boolean;
  at: number;
}

/** Rolls by one player this close together read as one roll of several dice. */
const TOGETHER_MS = 1500;

/** What came up in a roll's words, such as `4` and `2` in "rolled 4 and 2 (6)". */
function rolledValues(text: string): string[] | undefined {
  // An agent's roll of hidden dice only says how many: "rolled 2 dice".
  if (/^rolled \d+ dic?e$/.test(text)) return undefined;
  const rolled = /^rolled (.+?)(?: \(\d+\))?$/.exec(text);
  return rolled?.[1]?.split(/, | and /);
}

/** The words for a roll of several dice, with their total when they all show numbers. */
export function rolledText(values: readonly string[]): string {
  const last = values.at(-1) ?? '';
  const listed = values.length > 1 ? `${values.slice(0, -1).join(', ')} and ${last}` : last;
  const numbers = values.map(Number);
  const total = numbers.every(Number.isFinite) ? numbers.reduce((a, b) => a + b, 0) : undefined;
  return `rolled ${listed}${values.length > 1 && total !== undefined ? ` (${total})` : ''}`;
}

/**
 * The activity to show next: a roll right after another roll by the same player joins
 * it, so two dice rolled together read "rolled 4 and 2 (6)" and not just the last one.
 */
export function nextActivity(shown: ShownActivity | undefined, next: ShownActivity): ShownActivity {
  const before = shown && rolledValues(shown.text);
  const now = rolledValues(next.text);
  const together = shown?.name === next.name && next.at - shown.at < TOGETHER_MS;
  return before && now && together ? { ...next, text: rolledText([...before, ...now]) } : next;
}
