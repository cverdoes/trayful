import { useEffect, useState } from 'react';
import type { ProjectView } from '@trayful/core';
import { followTable, go } from '../route';
import { useStore } from '../store';
import { suggestName, tableChoices } from '../tables';
import { countChoices } from './playerCount';
import { ask, confirm, fill, type FormField } from '../ui/dialogs';

interface ProjectSummary {
  id: string;
  name: string;
  problems: string[];
  tables: string[];
}

const NEW = '\u0000new';
const DUPLICATE = '\u0000duplicate';
const RENAME = '\u0000rename';
const DELETE = '\u0000delete';
const NEW_PROJECT = '\u0000new-project';
/** The setup choice that lays everything out in rows, sent as `false`. */
const NO_SETUP = '';

/** Switches between the tables (and projects) of the workspace, and makes new ones of both. */
export function TableMenu() {
  const view = useStore((s) => s.view);
  const host = useStore((s) => s.me?.host);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const refresh = () =>
    void fetch('/api/projects')
      .then((r) => r.json())
      .then((p: ProjectSummary[]) => setProjects(p));
  useEffect(refresh, []);
  if (!view) return null;
  // Switching and making tables is the host's: a guest plays at the table they were invited to.
  if (!host) return <span className="table-menu muted">{view.table}</span>;
  const tables = projects.find((p) => p.id === view.project)?.tables ?? [view.table];
  const onChange = (value: string) =>
    choose(value, view, tables).catch((err: unknown) => {
      useStore.setState({ error: { message: (err as Error).message, at: Date.now() } });
      refresh();
    });

  return (
    <select
      className="table-menu"
      data-tour="table-menu"
      aria-label="Table"
      value={`${view.project}/${view.table}`}
      onFocus={refresh}
      onChange={(e) => void onChange(e.target.value)}
    >
      {(projects.length
        ? projects
        : [{ id: view.project, name: view.name, problems: [], tables }]
      ).map((p) => (
        <optgroup key={p.id} label={p.problems.length ? `${p.name} (has errors)` : p.name}>
          {tableChoices(p, view).map((t) => (
            <option
              key={t}
              value={`${p.id}/${t}`}
              disabled={p.problems.length > 0 && p.id !== view.project}
            >
              {t}
            </option>
          ))}
        </optgroup>
      ))}
      <optgroup label="This table">
        <option value={NEW}>New table…</option>
        <option value={DUPLICATE}>Duplicate this table…</option>
        <option value={RENAME}>Rename this table…</option>
        <option value={DELETE}>Delete this table…</option>
      </optgroup>
      <optgroup label="Projects">
        <option value={NEW_PROJECT}>New project…</option>
      </optgroup>
    </select>
  );
}

/** Acts on an option picked in the menu: another table, or a new, copied, renamed or deleted one. */
async function choose(value: string, view: ProjectView, tables: string[]): Promise<void> {
  if (value === NEW || value === DUPLICATE) await createTable(view, tables, value === DUPLICATE);
  else if (value === RENAME) await renameTable(view);
  else if (value === DELETE) await deleteTable(view, tables);
  else if (value === NEW_PROJECT) await createProject();
  else {
    const [project, table] = value.split('/');
    go({ project: project!, table });
  }
}

async function createTable(view: ProjectView, tables: string[], copy: boolean): Promise<void> {
  const answers = await fill({
    title: copy ? `Duplicate ${view.table}` : 'New table',
    fields: [
      { name: 'name', label: copy ? 'Name for the copy' : 'Name', value: suggestName(tables) },
      ...(copy || view.setups.length === 0 ? [] : [setupField(view), playersField(view)]),
    ],
    action: copy ? 'Duplicate' : 'Create',
  });
  if (!answers) return;
  const { name, setup, players } = answers;
  await api('POST', '/api/tables', {
    project: view.project,
    name,
    ...(copy ? { from: view.table } : {}),
    ...(setup === undefined ? {} : { setup: setup || false }),
    ...(players === undefined ? {} : { players: Number(players) }),
  });
  go({ project: view.project, table: name });
}

/** A choice of the project's setups, starting on its default; none lays everything out in rows. */
function setupField(view: ProjectView): FormField {
  return {
    name: 'setup',
    label: 'Set up as',
    value: view.setup ?? NO_SETUP,
    options: [
      ...view.setups.map((s) => ({ value: s.id, label: s.name })),
      { value: NO_SETUP, label: 'No setup: everything in rows' },
    ],
  };
}

/** How many players to set up for, when the setup picked takes a count. */
function playersField(view: ProjectView): FormField {
  return {
    name: 'players',
    label: 'Players',
    options: (answers) => countChoices(view.setups.find((s) => s.id === answers.setup)?.players),
  };
}

/** How a new project can start: from the starter, or with nothing in it. */
const STARTS = [
  { value: 'starter', label: 'The starter: a card type, a deck and a token' },
  { value: 'empty', label: 'Empty: no components yet' },
];

/** A new project, from the starter or empty, opened at once on its first table. */
async function createProject(): Promise<void> {
  const answers = await fill({
    title: 'New project',
    fields: [
      { name: 'name', label: 'Name of the game' },
      { name: 'start', label: 'Start from', options: STARTS },
    ],
    action: 'Create',
  });
  if (!answers?.name) return;
  const body = { name: answers.name, empty: answers.start === 'empty' };
  const { id } = (await api('POST', '/api/projects', body)) as { id: string };
  go({ project: id });
}

/** A new name for this table; everyone at it follows it there. */
async function renameTable(view: ProjectView): Promise<void> {
  const name = await ask({
    title: `Rename ${view.table}`,
    text: 'Everyone at the table moves with it, and invite links keep working.',
    label: 'New name',
    value: view.table,
    action: 'Rename',
  });
  if (!name || name === view.table) return;
  await api('POST', '/api/tables/rename', { project: view.project, from: view.table, to: name });
  followTable(name);
}

async function deleteTable(view: ProjectView, tables: string[]): Promise<void> {
  const yes = await confirm({
    title: `Delete table "${view.table}"?`,
    text: 'The table is deleted for good. This cannot be undone.',
    action: 'Delete',
    danger: true,
  });
  if (!yes) return;
  const query = new URLSearchParams({ project: view.project, name: view.table });
  await api('DELETE', `/api/tables?${query}`);
  go({ project: view.project, table: tables.find((t) => t !== view.table) });
}

async function api(method: string, url: string, body?: unknown): Promise<unknown> {
  const response = await fetch(url, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = (await response.json()) as { error?: string };
  if (!response.ok) throw new Error(result.error ?? response.statusText);
  return result;
}
