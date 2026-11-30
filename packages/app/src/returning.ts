// Guests coming back when their browser no longer proves who they are, and the host's
// tools for guests who are away.
import { route } from './route';
import { useStore } from './store';

/** The table this page shows, for requests that name it in their body. */
function thisTable(): { project?: string; table?: string } {
  const { project, table } = route();
  return { project, table };
}

/** Posts to the server and returns its answer, or throws with the reason it gave. */
async function post<T>(url: string, body: object): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? response.statusText);
  return result;
}

/**
 * Asks the host to let this browser back in as a guest who played here before. Waits
 * for their answer, up to a minute and a half; throws when they said no or did not answer.
 */
export async function comeBackAs(player: string): Promise<void> {
  await post('/api/rejoin', { ...thisTable(), player });
}

/**
 * Copies a one-time link that signs a guest back in on any browser (host only), and
 * says whether it did.
 */
export async function copyReturnLink(player: string): Promise<boolean> {
  try {
    const { links } = await post<{ links: string[] }>(
      `/api/players/${encodeURIComponent(player)}/return-link`,
      thisTable(),
    );
    if (!links[0]) {
      throw new Error('Start Trayful with --share or --tunnel so others can reach it by a link.');
    }
    await navigator.clipboard.writeText(links[0]);
    return true;
  } catch (err) {
    showError(err);
    return false;
  }
}

/** Puts the cards of a guest who is away on the table, face down (host only). */
export async function emptyHandOf(player: string): Promise<void> {
  try {
    await post(`/api/players/${encodeURIComponent(player)}/empty-hand`, thisTable());
  } catch (err) {
    showError(err);
  }
}

function showError(err: unknown): void {
  const message = err instanceof Error ? err.message : String(err);
  useStore.setState({ error: { message, at: Date.now() } });
}
