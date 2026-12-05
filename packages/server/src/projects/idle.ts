import type { TableSession } from '../play/session.js';

/**
 * Closes the open tables that nobody has watched or changed for `idleMs`, saved, except
 * `keep`, the table agents play on. A closed table opens again from its file when it is
 * next asked for, so this only gives back the memory of tables nobody is at.
 */
export async function closeIdleTables(
  sessions: Map<string, TableSession>,
  keep: TableSession | undefined,
  idleMs: number,
  now: number,
): Promise<void> {
  for (const [key, session] of [...sessions]) {
    const idle = session.idleFor(now);
    if (session === keep || idle === undefined || idle < idleMs) continue;
    // Out of the map first, so a visit meanwhile opens the table afresh from its file.
    sessions.delete(key);
    await session.close();
  }
}
