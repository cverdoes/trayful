import type { TableEngine } from '@trayful/core';

/** Changes that leave the pieces as the setup laid them: sitting down, and keeping turns. */
const UNTOUCHING = new Set(['sit', 'endTurn', 'setTurn', 'stopTurns']);

/**
 * Whether a table is as its setup left it, apart from players sitting down and turns. Then
 * setting it up again for the players who sat down loses nothing of a game.
 */
export class SetupWatch {
  private untouched: boolean;

  /** `fresh` says the table was just set up; a table read from its file may have been played. */
  constructor(engine: TableEngine, fresh: boolean) {
    this.untouched = fresh;
    engine.subscribe((_, change) => {
      if (change.command.type === 'replace') this.untouched = change.kind === 'apply';
      else if (!UNTOUCHING.has(change.command.type)) this.untouched = false;
    });
  }

  get now(): boolean {
    return this.untouched;
  }
}
