import { erase, mark } from './marks.js';
import { arrange, move } from './move.js';
import { flip, lock, roll, rotate, setValue } from './pieces.js';
import { deal, draw, layout, order, shuffle, stack, take } from './piles.js';
import { settle } from './settle.js';
import { addSurface, editSurface, removeSurface, sit } from './surfaces.js';
import { endTurn, setTurn, stopTurns } from './turns.js';
import type { Catalog, TableState } from '../table/state.js';
import type { Command } from './command.js';
import { CommandError, Transaction, unique } from './transaction.js';

export { CommandError };
export type { Command, CommandOf, CommandType } from './command.js';
export { isCommandType, parseCommand } from './parse.js';

/** Applies a command and returns the new state. The input state is never modified. */
export function applyCommand(state: TableState, command: Command, catalog: Catalog): TableState {
  const tx = new Transaction(state, catalog);
  switch (command.type) {
    case 'move':
      move(tx, command);
      break;
    case 'arrange':
      arrange(tx, command);
      break;
    case 'flip':
      for (const id of unique(command.ids)) flip(tx, id);
      break;
    case 'rotate':
      for (const id of unique(command.ids)) rotate(tx, id, command.steps, command.degrees);
      break;
    case 'stack':
      stack(tx, command.ids, command.onto);
      break;
    case 'draw':
      draw(tx, command);
      break;
    case 'deal':
      deal(tx, command);
      break;
    case 'take':
      take(tx, command);
      break;
    case 'layout':
      layout(tx, command.id, command.layout);
      break;
    case 'shuffle':
      shuffle(tx, command.id);
      break;
    case 'order':
      order(tx, command);
      break;
    case 'roll':
      roll(tx, command.id);
      break;
    case 'setValue':
      setValue(tx, command.id, command.value);
      break;
    case 'lock':
      for (const id of unique(command.ids)) lock(tx, id, command.locked);
      break;
    case 'mark':
      mark(tx, command);
      break;
    case 'erase':
      erase(tx, command.at);
      break;
    case 'addSurface':
      addSurface(tx, command.id, command);
      break;
    case 'editSurface':
      editSurface(tx, command.id, command);
      break;
    case 'removeSurface':
      removeSurface(tx, command.id, command.to);
      break;
    case 'sit':
      sit(tx, command.surface, command.player);
      break;
    case 'endTurn':
      endTurn(tx);
      break;
    case 'setTurn':
      setTurn(tx, command);
      break;
    case 'stopTurns':
      stopTurns(tx);
      break;
    default:
      // `parseCommand` lets only known types in; a command type without a case fails to compile.
      throw new Error(`Unknown command "${(command satisfies never as { type: string }).type}".`);
  }
  settle(tx);
  return tx.commit();
}
