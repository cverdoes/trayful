// Save as setup: the host writes the table as it lies now into the project's setups,
// so New table and Start over can set up from it.
import { json } from '../http';
import { useStore } from '../store';
import { ask, confirm } from '../ui/dialogs';

interface Saved {
  id: string;
  file: string;
  inHands: number;
}

interface Table {
  project: string;
  table: string;
}

/** Asks for a name, saves the setup, and asks first before replacing one of that name. */
export async function saveAsSetup(at: Table): Promise<void> {
  const name = await ask({
    title: 'Save as setup',
    text: "Writes the table as it lies now into the project's setups, so New table and Start over can set up from it.",
    label: 'Name of the setup',
    action: 'Save',
  });
  if (!name) return;
  try {
    const saved = await save(at, name);
    if (saved) useStore.setState({ activity: savedNotice(saved) });
  } catch (err) {
    useStore.setState({
      error: { message: err instanceof Error ? err.message : String(err), at: Date.now() },
    });
  }
}

/** Saves, asking before replacing a setup of that name; nothing when the host says no. */
async function save(at: Table, name: string): Promise<Saved | undefined> {
  const first = await send(at, name, false);
  if (first.status !== 409) return json<Saved>(first);
  const replace = await confirm({
    title: `Replace the setup "${name}"?`,
    text: 'The project has a setup of that name. Saving the table replaces its steps.',
    action: 'Replace',
    danger: true,
  });
  return replace ? json<Saved>(await send(at, name, true)) : undefined;
}

function send(at: Table, name: string, replace: boolean): Promise<Response> {
  return fetch('/api/setups', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...at, name, replace }),
  });
}

/** What the activity line says once the setup is saved. */
function savedNotice({ file, inHands }: Saved) {
  return {
    name: 'Saved',
    text: `the table as ${file}${handsLeft(inHands)}.`,
    agent: false,
    at: Date.now(),
  };
}

function handsLeft(inHands: number): string {
  if (inHands === 0) return '';
  return inHands === 1
    ? '; the card in a hand stays out'
    : `; the ${inHands} cards in hands stay out`;
}
