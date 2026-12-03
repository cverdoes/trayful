// The player colours in a project's manifest, which its player kits are made in.
import { MANIFEST_FILE, PlayerColor } from '@trayful/formats';
import { z } from 'zod';
import {
  check,
  commit,
  oneAtATime,
  readDocument,
  requireCurrentFormat,
  type FileChange,
} from './authoring.js';
import type { Workspace } from './workspace.js';
import { yamlText } from './yaml-patch.js';

/** Any number of player colours, as the manifest's `playerColors` holds them; none removes the key. */
const PlayerColors = z.array(PlayerColor).max(12);

/** `trayful.yaml` with its `playerColors` set to `colors`, or taken out when there are none. */
async function playerColorsChange(
  workspace: Workspace,
  projectId: string,
  colors: unknown,
): Promise<FileChange> {
  const project = workspace.project(projectId);
  requireCurrentFormat(project);
  const checked = check(PlayerColors, colors, 'player colours');
  const doc = await readDocument(project.dir, MANIFEST_FILE);
  if (checked.length === 0) doc.delete('playerColors');
  else doc.set('playerColors', doc.createNode(checked, { flow: true }));
  return { file: MANIFEST_FILE, content: yamlText(doc) };
}

/**
 * Sets the colours of the player kits, in seat order. Kits in a colour that is
 * gone leave the box, and open tables, with it.
 */
export const setPlayerColors = oneAtATime(
  async (workspace: Workspace, projectId: string, colors: unknown): Promise<void> => {
    await commit(workspace, projectId, [await playerColorsChange(workspace, projectId, colors)]);
  },
);
