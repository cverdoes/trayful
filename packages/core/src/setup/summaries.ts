import { playerRange } from '@trayful/formats/browser';
import type { ResolvedProject } from '@trayful/formats';

/** A setup as the New table dialog offers it. */
export interface SetupSummary {
  /** File name without `.yaml`, as tables and commands name it. */
  id: string;
  /** Display name: the setup's `name`, else its id. */
  name: string;
  /** How many players it is for, when it takes a count. */
  players?: { min: number; max: number };
}

/** The project's setups, by id and display name, and how many players each is for. */
export function setupSummaries(project: ResolvedProject): SetupSummary[] {
  return Object.entries(project.setups).map(([id, setup]) => {
    const players = playerRange(setup);
    return { id, name: setup.name ?? id, ...(players ? { players } : {}) };
  });
}
