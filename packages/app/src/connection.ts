import type { ProjectView, ServerMessage } from '@trayful/core';
import { landIn } from './motion/glides';
import { settleIn } from './motion/motions';
import { forgetJoin, route, tableQuery } from './route';
import { waitingForRepository } from './repository/api';
import { snapshotTable } from './snapshot';
import { dropWhileOffline, useStore, type Me } from './store';

/**
 * Finds out who this browser plays as, then connects; or, for someone who has
 * an invite but no name yet, waits for them to join first.
 */
export async function start(): Promise<void> {
  let me: Me;
  try {
    me = (await (await fetch('/api/me')).json()) as Me;
  } catch {
    useStore.setState({ fatal: 'Could not reach the Trayful server.' });
    return;
  }
  useStore.setState({ me });
  if (me.host && (await waitingForRepository())) useStore.setState({ gate: 'connect' });
  else if (!me.host && !me.invited && !me.joined) useStore.setState({ gate: 'closed' });
  else if (!me.player || (route().join && !me.joined)) useStore.setState({ gate: 'join' });
  else {
    if (route().join) forgetJoin();
    connect();
  }
}

/** Joins the table under a name, then connects. */
export async function join(name: string): Promise<void> {
  const response = await fetch('/api/join', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  const result = (await response.json()) as { error?: string };
  if (!response.ok) throw new Error(result.error ?? response.statusText);
  forgetJoin();
  useStore.setState({ gate: undefined });
  await start();
}

/** Sends an engine away from the table for good (host only). Its connection closes. */
export async function dismissEngine(id: string): Promise<void> {
  const response = await fetch(`/api/engines/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!response.ok) {
    const result = (await response.json()) as { error?: string };
    useStore.setState({
      error: { message: result.error ?? response.statusText, at: Date.now() },
    });
  }
}

/** Connects to the Trayful server, loading the project and keeping the table in sync. Reconnects on loss. */
export function connect(): void {
  void loadView();
  open(0);
}

async function loadView(): Promise<void> {
  const response = await fetch(`/api/project${tableQuery()}`);
  if (!response.ok) {
    const { error } = (await response.json()) as { error: string };
    useStore.setState({ fatal: error });
    return;
  }
  useStore.setState({ view: (await response.json()) as ProjectView });
}

function sendSnapshot(socket: WebSocket, id: string, surface?: string): void {
  try {
    socket.send(JSON.stringify({ type: 'snapshot', id, png: snapshotTable(surface) }));
  } catch (err) {
    socket.send(JSON.stringify({ type: 'snapshot', id, error: (err as Error).message }));
  }
}

function open(previousAttempts: number): void {
  let attempt = previousAttempts;
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(`${protocol}//${location.host}/ws${tableQuery()}`);
  useStore.setState({ status: 'connecting' });

  socket.addEventListener('open', () => {
    attempt = 0;
    // A restarted server counts revisions from zero again.
    useStore.setState({
      status: 'online',
      revision: -1,
      // The server sends the prompts still waiting, and the playtest running, if any.
      prompts: [],
      picked: [],
      playtest: undefined,
      send: (m) => socket.send(JSON.stringify(m)),
    });
  });
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data)) as ServerMessage;
    if (message.type === 'snapshot-request') {
      // An agent asked to see the table. Dice still tumbling would show it a face they
      // did not land on, so it waits for everything to come to rest, and pieces still
      // sliding to land where they lie.
      const { moving, glides } = useStore.getState();
      const now = performance.now();
      const wait = Math.max(settleIn(moving, now), landIn(glides, now));
      setTimeout(() => sendSnapshot(socket, message.id, message.surface), wait);
      return;
    }
    if (message.type === 'moved') {
      // The host renamed the table: follow it to its new name, keeping the rest of the address.
      const params = new URLSearchParams(location.search);
      params.set('table', message.table);
      location.search = params.toString();
      return;
    }
    if (message.type === 'render-request') {
      // An agent asked to see a component; RenderJob draws it and answers.
      useStore.setState({ renderJob: { id: message.id, component: message.component } });
      return;
    }
    useStore.getState().receive(message);
  });
  socket.addEventListener('close', () => {
    useStore.setState({ status: 'offline', send: dropWhileOffline });
    const delay = Math.min(5000, 250 * 2 ** attempt);
    setTimeout(() => open(attempt + 1), delay);
  });
}
