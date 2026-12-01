import type { TableEngine } from '@trayful/core';

/**
 * Whether a table is as its setup left it, apart from players sitting down. Then
 * setting it up again for the players who sat down loses nothing of a game.
 */
export class SetupWatch {
  private untouched: boolean;

  /** `fresh` says the table was just set up; a table read from its file may have been played. */
  constructor(engine: TableEngine, fresh: boolean) {
    this.untouched = fresh;
    engine.subscribe((_, change) => {
      if (change.command.type === 'replace') this.untouched = change.kind === 'apply';
      else if (change.command.type !== 'sit') this.untouched = false;
    });
  }

  get now(): boolean {
    return this.untouched;
  }
}
