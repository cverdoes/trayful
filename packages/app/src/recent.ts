// The moves a player can look back over: the last few things done at the table, by
// anyone, as the activity line said them. They hold only what the activity line
// shows, which never names a piece, so they give nothing away.
import { nextActivity, type ShownActivity } from './rolls';

/** One move in the list, and whether this viewer made it. */
export interface RecentMove extends ShownActivity {
  mine: boolean;
}

/** How many moves the list keeps. */
export const RECENT_MOVES = 20;

/**
 * The list once `next` has happened, newest first. A roll right after another roll by
 * the same player joins it, as on the activity line; a different table starts over.
 */
export function recentAfter(
  recent: readonly RecentMove[],
  sameTable: boolean,
  next: RecentMove | undefined,
): readonly RecentMove[] {
  const kept = sameTable ? recent : [];
  if (!next) return kept;
  const [last, ...rest] = kept;
  const joined = last?.mine === next.mine ? nextActivity(last, next) : next;
  if (joined !== next) return [{ ...joined, mine: next.mine }, ...rest];
  return [next, ...kept].slice(0, RECENT_MOVES);
}
