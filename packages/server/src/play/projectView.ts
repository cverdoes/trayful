// What a browser at the table needs to know about a project to draw it and read its rules.
import { setupSummaries, type ProjectView } from '@trayful/core';
import { kitColors, type ResolvedProject } from '@trayful/formats';
import { componentsOf } from './playtest.js';

/** The project as `/api/project` and the socket send it, for one table of it. */
export function projectView(
  project: ResolvedProject,
  at: { id: string; version: number; table: string },
): ProjectView {
  return {
    project: at.id,
    version: at.version,
    name: project.manifest.name,
    table: at.table,
    assets: project.assets,
    playerColors: kitColors(project.manifest),
    legacy: project.legacy,
    setups: setupSummaries(project),
    ...(project.manifest.setup ? { setup: project.manifest.setup } : {}),
    // Strip loader bookkeeping; clients only need the type definitions.
    types: componentsOf(project),
    rules: project.rules,
  };
}
