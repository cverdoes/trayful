import type { Vec2 } from '@trayful/formats/browser';
import type { StackLayout } from '../table/layout.js';
import { erase, mark } from './marks.js';
import { arrange, move } from './move.js';
import { flip, lock, roll, rotate, setValue } from './pieces.js';
import { deal, draw, layout, order, shuffle, stack, take } from './piles.js';
import { settle } from './settle.js';
import { addSurface, editSurface, removeSurface, sit } from './surfaces.js';
import { endTurn, setTurn, stopTurns } from './turns.js';
import type { Catalog, TableState } from '../table/state.js';
import type { Target } from '../table/refs.js';
import { CommandError, Transaction, unique } from './transaction.js';

export { CommandError };

/**
 * Every change to a table is one of these commands. The UI and the MCP server
 * both send commands, so they share validation, undo and the history log.
 */
export type Command =
  /**
   * Move objects by an offset, or move them to a target. With a position the first
   * object goes there and the others keep their places relative to it; with a snap
   * target each object takes the next free spot. `into` records that the moved
   * objects now sit in a snap spot or area, without changing where they land.
   * Pieces snapped onto a moved object ride along with it. Pieces played from a
   * hand land side by side at `to`, turned to `face` (default up). With a position,
   * `surface` names the surface it is on (default: where each object already lies);
   * `surface:<id>` as `to` sends the objects to free room on that surface.
   */
  | {
      type: 'move';
      ids: string[];
      by?: Vec2;
      to?: Target;
      into?: string;
      face?: 'up' | 'down';
      surface?: string;
    }
  /**
   * Move each object to a position of its own on the surface it lies on, in one step:
   * `at[i]` is where `ids[i]` goes. For lining pieces up, spacing them out or laying
   * them in a grid. Pieces snapped onto a moved object ride along with it.
   */
  | { type: 'arrange'; ids: string[]; at: Vec2[] }
  /** Turn objects over. Flipping a stack turns the whole pile over, reversing its order. */
  | { type: 'flip'; ids: string[] }
  /** Rotate by whole steps of the type's `rotationStep` (default 90°), or by free degrees. */
  | { type: 'rotate'; ids: string[]; steps?: number; degrees?: number }
  /** Put objects on top of a piece or stack, in the order given (last ends on top). */
  | { type: 'stack'; ids: string[]; onto: string }
  /**
   * Take cards off the top of a stack, or its bottom with `bottom`, to a target, or
   * pieces at random out of a bag, named `owner/target`. Several land as a new stack.
   */
  | {
      type: 'draw';
      from: string;
      count?: number;
      bottom?: boolean;
      to: Target;
      face?: 'up' | 'down';
      surface?: string;
    }
  /**
   * Deal cards from the top of a stack, one at a time to each target in turn, for
   * `count` rounds. A whole snap target such as `main-board/market` counts as each
   * of its spots. Cards dealt to the same place form a pile.
   */
  | {
      type: 'deal';
      from: string;
      to: Target | Target[];
      count?: number;
      face?: 'up' | 'down';
      surface?: string;
    }
  /** Take one particular piece out of a stack, wherever it is in the pile. */
  | { type: 'take'; id: string; to: Target; face?: 'up' | 'down'; surface?: string }
  /** Change how a stack's pieces lie: in a pile, a fan, or spread out side by side. */
  | { type: 'layout'; id: string; layout: StackLayout }
  | { type: 'shuffle'; id: string }
  /**
   * Put a stack's pieces in a new order, bottom to top, or a hand's (`hand:<player>`)
   * left to right: exactly the pieces it holds.
   */
  | { type: 'order'; id: string; items: string[] }
  | { type: 'roll'; id: string }
  /** Set a counter's number or a die's face. */
  | { type: 'setValue'; id: string; value: number | string }
  | { type: 'lock'; ids: string[]; locked: boolean }
  /**
   * Press a `stamp` onto one stamp spot, or write `text` on one text spot, such as
   * `sheet.1/boxes/4`; what was there before is replaced. Give one of the two.
   */
  | { type: 'mark'; at: string; stamp?: string; text?: string }
  /** Take the stamp or text off one spot. */
  | { type: 'erase'; at: string }
  /**
   * Add a surface: a separate play space with its own positions. Its tile goes after
   * `after` (`centre` for first), or last. A `seat` is somewhere a player can sit;
   * a `color` tints its tile frame and chip.
   */
  | {
      type: 'addSurface';
      id: string;
      name?: string;
      seat?: boolean;
      color?: string;
      after?: string;
    }
  /**
   * Rename a surface, make it a seat or not, colour it (`""` for none), or move its
   * tile after another.
   */
  | {
      type: 'editSurface';
      id: string;
      name?: string;
      seat?: boolean;
      color?: string;
      after?: string;
    }
  /** Remove a surface; what lies on it goes to the surface `to`. Never the Centre. */
  | { type: 'removeSurface'; id: string; to?: string }
  /** Sit a player at a seat, or stand whoever sits there up when `player` is left out. */
  | { type: 'sit'; surface: string; player?: string }
  /**
   * Pass the turn on: to the next player in turn order (seat order, or the table's
   * list while nobody sits), starting a new round after the last; for everyone's
   * turn, start the next round. Turns are a reminder: they never refuse a move.
   */
  | { type: 'endTurn' }
  /**
   * Say whose turn it is (`player`, or `everyone`) and which `round`, starting turns
   * when nobody keeps them. `order` is who takes turns while nobody sits at a seat.
   */
  | {
      type: 'setTurn';
      player?: string;
      everyone?: boolean;
      round?: number;
      order?: string[];
    }
  /** Stop keeping turns at the table. */
  | { type: 'stopTurns' };

export type CommandType = Command['type'];

/** Applies a command and returns the new state. The input state is never modified. */
export function applyCommand(state: TableState, command: Command, catalog: Catalog): TableState {
  const tx = new Transaction(state, catalog);
  switch (command.type) {
    case 'move':
      move(tx, command);
      break;
    case 'arrange':
      arrange(tx, command.ids, command.at);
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
      order(tx, command.id, command.items);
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
      // A command from the wire may name any type; a command type without a case fails to compile.
      throw new CommandError(`Unknown command "${(command satisfies never as Command).type}".`);
  }
  settle(tx);
  return tx.commit();
}
