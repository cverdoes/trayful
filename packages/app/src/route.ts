import { useSyncExternalStore } from 'react';

/**
 * The designer's pages: how components look, how many are in the box, the images
 * they use, the rules players read, and the project's own files and setups.
 */
export type DesignPage = 'components' | 'tray' | 'assets' | 'rules' | 'files';

/** Which project and table this page shows, from `?project=…&table=…` in its address. */
export function route(): {
  project?: string;
  table?: string;
  print: boolean;
  /** Design mode, showing the type named by `type` if any, on one of its pages. */
  design: boolean;
  page: DesignPage;
  type?: string;
  /** The Playtests page, on one playtest when `playtest` names it. */
  playtests: boolean;
  playtest?: string;
  join: boolean;
  /** Set when an invite link that no longer works was followed. */
  expiredInvite: boolean;
  /** The page that shows every shared component, which nothing links to. */
  ui: boolean;
  /** A page of the documentation, such as `howto/design-components.md`. */
  docs?: string;
} {
  const params = new URLSearchParams(location.search);
  return {
    project: params.get('project') ?? undefined,
    table: params.get('table') ?? undefined,
    print: params.has('print'),
    design: params.has('design'),
    page:
      (['assets', 'tray', 'rules', 'files'] as const).find((page) => params.has(page)) ??
      'components',
    type: params.get('type') ?? undefined,
    playtests: params.has('playtests'),
    playtest: params.get('playtest') ?? undefined,
    // Set by an invite link: ask for a name even on the host's computer.
    join: params.has('join'),
    expiredInvite: params.get('invite') === 'expired',
    ui: params.has('ui'),
    // A bare `?docs` opens the docs' first page.
    docs: params.get('docs')?.replace(/^$/, 'README.md') ?? undefined,
  };
}

/** The query string for API and socket requests about this page's table. */
export function tableQuery(): string {
  const { project, table } = route();
  const params = new URLSearchParams();
  if (project) params.set('project', project);
  if (table) params.set('table', table);
  const query = params.toString();
  return query ? `?${query}` : '';
}

/** Whether this page is on its way to a renamed table's new address. */
let following = false;

/**
 * Follows this page's table to its new name, keeping the rest of the address. The
 * renaming page hears of it twice, from its own request and from the server, and a
 * second navigation would only cut the first one short.
 */
export function followTable(table: string): void {
  if (following) return;
  following = true;
  const params = new URLSearchParams(location.search);
  params.set('table', table);
  location.search = params.toString();
}

/** Opens another table (or its print sheets) in this window. */
export function go(to: { project: string; table?: string; print?: boolean }): void {
  const params = new URLSearchParams({ project: to.project });
  if (to.table) params.set('table', to.table);
  if (to.print) params.set('print', '');
  location.search = params.toString();
}

/**
 * What the host does with a project: adjust its components, play with them on the
 * table, or look back at the playtests recorded with them.
 */
export type Mode = 'design' | 'play' | 'playtests';

/** Who to tell when the address changes without a reload. */
const listeners = new Set<() => void>();

function addressChanged(): void {
  for (const listener of listeners) listener();
}

function listen(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener('popstate', addressChanged);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('popstate', addressChanged);
  };
}

/** The address's query string, re-rendering when a mode switch or Back changes it. */
export function useAddress(): string {
  return useSyncExternalStore(listen, () => location.search);
}

/**
 * Switches between the modes without reloading, so the connection, the table and the
 * designer's state carry over; Back switches back. The designer's page and type stay
 * in the address in the other modes, so switching back returns to them; `type` shows
 * another type.
 */
export function showMode(mode: Mode, type?: string): void {
  const params = new URLSearchParams(location.search);
  params.delete('design');
  params.delete('playtests');
  params.delete('playtest');
  if (mode !== 'play') params.set(mode, '');
  if (type) params.set('type', type);
  history.pushState(null, '', `${location.pathname}?${params.toString()}`);
  addressChanged();
}

/** On the Playtests page: shows one playtest, or the list again; Back goes back. */
export function showPlaytest(id?: string): void {
  const params = new URLSearchParams(location.search);
  if (id) params.set('playtest', id);
  else params.delete('playtest');
  history.pushState(null, '', `${location.pathname}?${params.toString()}`);
  addressChanged();
}

/** Shows another design page, putting it in the address without reloading. */
export function showDesignPage(page: DesignPage): void {
  const params = new URLSearchParams(location.search);
  params.delete('assets');
  params.delete('tray');
  params.delete('rules');
  params.delete('files');
  if (page !== 'components') params.set(page, '');
  history.replaceState(null, '', `${location.pathname}?${params.toString()}`);
  addressChanged();
}

/** Puts the type shown in design mode in the address, so a reload or a shared link shows it again. */
export function showTypeInAddress(id: string): void {
  const params = new URLSearchParams(location.search);
  params.set('type', id);
  history.replaceState(null, '', `${location.pathname}?${params.toString()}`);
}

/** Changes the address's parameters without reloading, such as the print page's choices. */
export function replaceQuery(update: (params: URLSearchParams) => void): void {
  const params = new URLSearchParams(location.search);
  update(params);
  history.replaceState(null, '', `${location.pathname}?${params.toString()}`);
}

/** Drops `?join` from the address once the player has joined, so a reload goes straight in. */
export function forgetJoin(): void {
  const params = new URLSearchParams(location.search);
  params.delete('join');
  const query = params.toString();
  history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}`);
}
