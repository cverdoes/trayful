// Deleting a playtest, from the list or from its own page, once the host says yes.
import { useStore } from '../store';
import { confirm } from '../ui/dialogs';
import { deletePlaytest, type PlaytestSummary } from './api';
import { when } from './format';

/**
 * Asks before deleting a finished playtest's log, then deletes it. True once it is gone;
 * a refusal from the server shows as an error and leaves it.
 */
export async function removePlaytest(
  project: string,
  playtest: Pick<PlaytestSummary, 'id' | 'table' | 'started'>,
): Promise<boolean> {
  const yes = await confirm({
    title: 'Delete this playtest?',
    text: `The playtest at ${playtest.table} from ${when(playtest.started)}, with its notes and answers, is deleted from the project's playtests folder. This cannot be undone.`,
    action: 'Delete',
    danger: true,
  });
  if (!yes) return false;
  try {
    await deletePlaytest(project, playtest.id);
    return true;
  } catch (err) {
    useStore.setState({ error: { message: (err as Error).message, at: Date.now() } });
    return false;
  }
}
