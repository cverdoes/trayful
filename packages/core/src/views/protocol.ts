import type { Assets, ComponentType, KitColor, RulesDoc } from '@trayful/formats/browser';
import type { Command } from '../commands/index.js';
import type { TableView } from './privacy.js';
import type { Piece } from '../table/state.js';
import type { TableEvent } from './events.js';
import type { PlayerPrompt, PromptAnswer, PromptRequest } from './prompts.js';

/**
 * Messages between a Trayful server and its clients (the browser table today,
 * MCP and remote players later). Sent as JSON over a WebSocket at `/ws`.
 */
export type ClientMessage =
  /** A change to the table. With a `requestId`, the sender hears `done` or an `error` back. */
  | { type: 'command'; command: Command; requestId?: string }
  | { type: 'undo' }
  | { type: 'redo' }
  /**
   * Replace the table with a fresh one, set up the way it was or by the setup named
   * (`false` for straight out of the box), for `players` with a setup that takes a
   * count. Undoable.
   */
  | { type: 'reset'; seed?: number; setup?: string | false; players?: number }
  /** Answer to a `snapshot-request`: the whole table as a base64 PNG, or why it failed. */
  | { type: 'snapshot'; id: string; png?: string; error?: string }
  /** A player's answer to a prompt they were shown. */
  | { type: 'answer'; prompt: string; answer: PromptAnswer }
  /** A note for the playtest being recorded, about the pieces named if any. */
  | { type: 'note'; text: string; about?: string[] }
  /**
   * A player points at a spot on a surface (the Centre unless named), in millimetres,
   * for everyone at the table to see for a moment. Not a change to the table.
   */
  | { type: 'point'; at: [number, number]; surface?: string }
  /**
   * A player looks through a face-down pile in private: all of it, or its `top` pieces.
   * Only they see the faces, in a `looking` message; the others hear who is looking.
   */
  | { type: 'look'; id: string; top?: number }
  /** A player is done looking through a pile. */
  | { type: 'stop-looking' }
  /**
   * An engine asks players something: player ids, or `everyone` (every person at the
   * table). Answered with `asked`, or an `error` with the same `requestId`.
   */
  | {
      type: 'ask';
      to: string[] | 'everyone';
      prompt: PromptRequest;
      /** `all` (default) waits for everyone it is for; `first` closes on the first answer. */
      until?: 'all' | 'first';
      /** Seconds until it closes by itself. */
      expires?: number;
      requestId?: string;
    }
  /** An engine withdraws a prompt it asked. */
  | { type: 'cancel-prompt'; prompt: string }
  /**
   * An engine follows what happens at the table: the events after `since` (none
   * before now when left out), then each new one as an `events` message.
   */
  | { type: 'follow'; since?: number };

export type ServerMessage =
  | {
      type: 'state';
      /** The table as this client's player may see it: other hands and face-down faces hidden. */
      state: TableView;
      /** Increases with every change, so clients can ignore stale messages. */
      revision: number;
      canUndo: boolean;
      canRedo: boolean;
      /** Nothing has happened since the table was set up, but players sitting down. */
      untouched?: true;
      /** Who made this change and what it was, so people watching can follow along. */
      activity?: Activity;
      /**
       * Only to the player who made the change: pieces of theirs that now go by another
       * id, old to new, such as a card they turned face down, so it stays selected.
       */
      renamed?: Record<string, string>;
    }
  | { type: 'error'; message: string; requestId?: string }
  /** A command sent with a `requestId` was applied. */
  | { type: 'done'; requestId: string }
  /**
   * Asks a browser to render a surface of the table (the Centre unless named) to a
   * PNG and answer with a `snapshot` message.
   */
  | { type: 'snapshot-request'; id: string; surface?: string }
  /**
   * Asks a browser to draw one component (both sides) and answer with a `snapshot`
   * message, so an agent designing a type can see it.
   */
  | { type: 'render-request'; id: string; component: RenderRequest }
  /** The project files changed and loaded cleanly: redraw with these definitions. */
  | { type: 'project'; view: ProjectView }
  /** The project files changed but have errors; the table keeps the last good version. */
  | { type: 'problems'; problems: string[] }
  /** A player pointed at a spot on a surface (the Centre unless named): show it for a moment. */
  | { type: 'pointed'; player: string; at: [number, number]; surface?: string }
  /**
   * For one player only: the pieces they are looking through, bottom to top with their
   * faces, or no `look` once they are done, the pile was shuffled, or none are left in it.
   */
  | { type: 'looking'; look?: { pile: string; top?: number; cards: Piece[] } }
  /** Who is looking through which pile now, for everyone at the table. */
  | { type: 'lookers'; lookers: Looker[] }
  /** Who is at the table. Sent on connect and whenever someone joins, leaves or renames. */
  | { type: 'players'; players: PlayerInfo[]; you?: string }
  /**
   * The prompts this player has still to answer, oldest first. Sent on connect and
   * whenever one is asked, answered or withdrawn; an empty list clears them.
   */
  | { type: 'prompts'; prompts: PlayerPrompt[] }
  /** An engine's prompt was asked, as the players it is for are shown it. */
  | { type: 'asked'; prompt: PlayerPrompt; to: string[]; requestId?: string }
  /**
   * The playtest being recorded at the table, if any. Sent on connect while one runs,
   * and whenever one starts or ends; left out when none is running.
   */
  | { type: 'playtest'; playtest?: PlaytestStatus }
  /** The host renamed the table: it goes on under this name, and this one is closed. */
  | { type: 'moved'; table: string }
  /**
   * For an engine following the table: what happened, and the `next` to pass as `since`
   * when it reconnects. `missed` says older events were dropped before it caught up.
   */
  | { type: 'events'; events: TableEvent[]; next: number; missed?: boolean };

/** A playtest being recorded: its log's id, when it started, and how many notes it has. */
export interface PlaytestStatus {
  id: string;
  started: string;
  notes: number;
}

/** What to draw for `render-request`: a type, with field values for its `{{field}}` placeholders. */
export interface RenderRequest {
  type: string;
  data?: Record<string, string | number | boolean>;
  /** Both sides side by side (default), or just one. */
  face?: 'up' | 'down' | 'both';
}

export interface Activity {
  by: 'agent' | 'person';
  /** The player who acted, and their name. */
  player?: string;
  name?: string;
  /** What happened, in a few words, such as "dealt 5 cards". Never names hidden pieces. */
  text: string;
  /** Pieces every viewer should see move, such as dice that were rolled. */
  motion?: Motion;
  /**
   * The stacks pieces came out of, by the piece as this viewer knows it, so a card drawn
   * from a face-down deck can be seen sliding out of it. Only pieces the viewer sees now.
   */
  from?: Record<string, string>;
}

/**
 * Something tables show moving rather than just changing: dice tumbling, piles being
 * riffled. Only for the eye: the state message carries the outcome. Each viewer gets
 * only the ids they can see.
 */
export interface Motion {
  kind: 'roll' | 'shuffle';
  /** The dice rolled, or the stacks shuffled. */
  ids: string[];
}

/** How long each kind of motion lasts on the table, in milliseconds. */
export const MOTION_MS: Readonly<Record<Motion['kind'], number>> = { roll: 1200, shuffle: 800 };

/** How long a piece someone else moved takes to slide to where it landed, in milliseconds. */
export const GLIDE_MS = 450;

/** A player as other players see them. */
export interface PlayerInfo {
  id: string;
  name: string;
  color: string;
  kind: 'person' | 'agent';
  /** Engines are programs the host let in to run the game. */
  role: 'host' | 'guest' | 'agent' | 'engine';
  /** Whether they have this table open right now. */
  online: boolean;
}

/** What a client needs to draw a project's components, served at `/api/project`. */
export interface ProjectView {
  /** Project id within the workspace: its folder name. */
  project: string;
  /** Increases every time the project files are reloaded, so images can be fetched afresh. */
  version: number;
  name: string;
  table: string;
  /** The images and colours faces refer to by name. */
  assets: Assets;
  /** The colours of the player kits, in seat order; empty when the project has none. */
  playerColors: KitColor[];
  /** True while the project is in the first file format, which the designer does not change. */
  legacy: boolean;
  types: Record<string, ComponentType>;
  /** The project's setups, and the one a new table starts from by default. */
  setups: SetupSummary[];
  setup?: string;
  /** The rules and player aids, as Markdown, for everyone at the table. */
  rules: RulesDoc[];
}

/** A setup as the New table dialog offers it. */
export interface SetupSummary {
  /** File name without `.yaml`, as tables and commands name it. */
  id: string;
  /** Display name: the setup's `name`, else its id. */
  name: string;
  /** How many players it is for, when it takes a count. */
  players?: { min: number; max: number };
}

/** A player looking through a pile in private, as everyone at the table hears of it. */
export interface Looker {
  player: string;
  pile: string;
  /** How many pieces off the top, when not the whole pile. */
  top?: number;
}
