/**
 * The messages an engine exchanges with a Trayful table, written out in full so the
 * published client needs nothing else. They mirror the server's own definitions, and
 * a test keeps the two the same.
 */

/** An `[x, y]` position on the table, in millimetres. */
export type Vec2 = [number, number];

/**
 * Where pieces go: a position, a drop area or spot such as `board/market/2`, `hand:<player>`,
 * or free room on a surface as `surface:<id>`.
 */
export type Target = Vec2 | string;

/** A stamp pressed on a spot, or text written there. */
export type Mark = { stamp: string } | { text: string };

/** One component on the table. */
export interface Piece {
  kind: 'piece';
  /** Stable component id from the inventory; a stand-in starting `hidden-` for a hidden piece. */
  id: string;
  /** The component's type in the library. */
  type: string;
  /** Its field values; a hidden piece shows only what its back shows. */
  data?: Record<string, string | number | boolean>;
  pos: Vec2;
  rot: number;
  face: 'up' | 'down';
  z: number;
  locked?: boolean;
  /** The surface it lies on; none for the Centre, or while in a stack, hand or bag. */
  surface?: string;
  /** A counter's number or the face a die shows. */
  value?: number | string;
  /** The stack holding it. */
  parent?: string;
  /** The snap spot it sits in, as `pieceId/target/index`. */
  snap?: string;
  /** The player whose hand holds it. */
  hand?: string;
  /** The bag holding it, as `pieceId/target`. */
  bag?: string;
  marks?: Record<string, Mark>;
}

/** An ordered pile of pieces, such as a deck: `items` from bottom to top. */
export interface Stack {
  kind: 'stack';
  id: string;
  name?: string;
  pos: Vec2;
  rot: number;
  z: number;
  readonly items: readonly string[];
  locked?: boolean;
  /** The surface it lies on; none for the Centre. */
  surface?: string;
  snap?: string;
  layout?: 'pile' | 'fan' | 'spread';
}

export type TableObject = Piece | Stack;

/** A separate play space on the table. Everyone sees every surface. */
export interface Surface {
  /** `centre` is the Centre, which every table has. */
  id: string;
  name: string;
  /** Somewhere a player can sit. */
  seat?: boolean;
  /** Colour of its tile frame and chip: a project colour name or a CSS colour. */
  color?: string;
  /** Who sits here. */
  player?: string;
}

/** Whose turn it is, and the round. Only a reminder: nobody is stopped from moving. */
export interface TableTurn {
  /** Counting from 1. */
  round: number;
  /** Whose turn it is; left out, it is everyone's. */
  player?: string;
  /** Who takes turns while nobody sits at a seat. */
  order?: string[];
}

/** The table as the engine may see it. */
export interface TableView {
  format: 'trayful/1';
  /** The table's name. Never its random generator, whose state would predict shuffles. */
  table: string;
  /** The surfaces besides the Centre, in tile order; the Centre is listed only when renamed. */
  surfaces?: readonly Surface[];
  /** Whose turn it is, once someone keeps turns. */
  turn?: TableTurn;
  objects: Readonly<Record<string, TableObject>>;
  /** How many pieces each player holds, by player id. */
  hands: Record<string, number>;
  /** How many pieces each bag holds, by `owner/target`. */
  bags: Record<string, number>;
}

/** A change to the table: the same commands the browser sends. */
export type Command =
  | {
      type: 'move';
      ids: string[];
      by?: Vec2;
      to?: Target;
      into?: string;
      face?: 'up' | 'down';
      /** With a position in `to`: the surface it is on. */
      surface?: string;
    }
  | { type: 'arrange'; ids: string[]; at: Vec2[] }
  | { type: 'flip'; ids: string[] }
  | { type: 'rotate'; ids: string[]; steps?: number; degrees?: number }
  | { type: 'stack'; ids: string[]; onto: string }
  | {
      type: 'draw';
      from: string;
      count?: number;
      bottom?: boolean;
      to: Target;
      face?: 'up' | 'down';
      surface?: string;
    }
  | {
      type: 'deal';
      from: string;
      to: Target | Target[];
      count?: number;
      face?: 'up' | 'down';
      surface?: string;
    }
  | { type: 'take'; id: string; to: Target; face?: 'up' | 'down'; surface?: string }
  | { type: 'layout'; id: string; layout: 'pile' | 'fan' | 'spread' }
  | { type: 'shuffle'; id: string }
  | { type: 'order'; id: string; items: string[] }
  | { type: 'roll'; id: string }
  | { type: 'setValue'; id: string; value: number | string }
  | { type: 'lock'; ids: string[]; locked: boolean }
  | { type: 'mark'; at: string; stamp?: string; text?: string }
  | { type: 'erase'; at: string }
  | {
      type: 'addSurface';
      id: string;
      name?: string;
      seat?: boolean;
      color?: string;
      after?: string;
    }
  | {
      type: 'editSurface';
      id: string;
      name?: string;
      seat?: boolean;
      color?: string;
      after?: string;
    }
  | { type: 'removeSurface'; id: string; to?: string }
  | { type: 'sit'; surface: string; player?: string }
  | { type: 'endTurn' }
  | {
      type: 'setTurn';
      player?: string;
      everyone?: boolean;
      round?: number;
      order?: string[];
    }
  | { type: 'stopTurns' };

export type PromptKind = 'message' | 'confirm' | 'choice' | 'pick' | 'place' | 'number' | 'text';

/** What every prompt has, whatever it asks. */
interface PromptBase {
  title?: string;
  text: string;
  /** A piece or place to show the prompt next to, as a bubble. */
  anchor?: string;
  /** Pieces or places to light up while the prompt is open. */
  highlight?: string[];
}

/** How many to pick in a choice, pick or place (default 1). */
interface PickCount {
  min?: number;
  max?: number;
}

/** What to ask players, by kind: each kind has the fields that mean something for it. */
export type PromptRequest =
  | (PromptBase & {
      kind: 'message' | 'confirm' | 'text';
      options?: undefined;
      candidates?: undefined;
      min?: undefined;
      max?: undefined;
    })
  | (PromptBase &
      PickCount & {
        kind: 'choice';
        /** At least two. */
        options: { id: string; label: string }[];
        candidates?: undefined;
      })
  | (PromptBase &
      PickCount & {
        kind: 'pick' | 'place';
        /** For `pick`: piece or stack ids. For `place`: drop areas or spots, such as `board/market/2`. */
        candidates: string[];
        options?: undefined;
      })
  | (PromptBase & {
      kind: 'number';
      /** The lowest and highest number the player may give. */
      min?: number;
      max?: number;
      options?: undefined;
      candidates?: undefined;
    });

/** A prompt as its players see it. */
export type PlayerPrompt = PromptRequest & {
  id: string;
  /** Who asks, by name. */
  from: string;
  /** When it closes by itself, as an ISO date. */
  expires?: string;
};

/** `true` for a message, yes or no for a confirm, the ids picked, or what was typed. */
export type PromptAnswer = boolean | string[] | number | string;

/** Something that happened at the table, numbered by `seq`. */
export type TableEvent = { seq: number; at: string } & (
  | {
      kind: 'changed';
      change: 'apply' | 'undo' | 'redo';
      player?: string;
      name?: string;
      /** A few words, such as "drew 1 piece into their hand". */
      text: string;
      revision: number;
      /** Pieces and stacks on the table that changed. */
      objects: string[];
    }
  | { kind: 'answered'; prompt: string; player: string; answer: PromptAnswer }
  | { kind: 'prompt-closed'; prompt: string; reason: 'answered' | 'cancelled' | 'expired' }
  | { kind: 'joined' | 'left'; player: string }
  /** Whose turn it is now; without a `round`, nobody keeps turns now. */
  | { kind: 'turn'; round?: number; player?: string; name?: string }
);

/** Someone at the table. */
export interface PlayerInfo {
  id: string;
  name: string;
  color: string;
  kind: 'person' | 'agent';
  role: 'host' | 'guest' | 'agent' | 'engine';
  online: boolean;
}

/** Who made a change and what it was. */
export interface Activity {
  by: 'agent' | 'person';
  player?: string;
  name?: string;
  text: string;
  motion?: { kind: 'roll' | 'shuffle'; ids: string[] };
  /** The stacks pieces came out of, by the piece as this engine knows it. */
  from?: Record<string, string>;
}

/** What an engine sends. */
export type EngineMessage =
  | { type: 'command'; command: Command; requestId?: string }
  | { type: 'undo' }
  | { type: 'redo' }
  | {
      type: 'ask';
      to: string[] | 'everyone';
      prompt: PromptRequest;
      until?: 'all' | 'first';
      expires?: number;
      requestId?: string;
    }
  | { type: 'cancel-prompt'; prompt: string }
  | { type: 'follow'; since?: number };

/** What the table sends an engine. Messages meant for browsers are listed so they can be ignored. */
export type TableMessage =
  | {
      type: 'state';
      state: TableView;
      revision: number;
      canUndo: boolean;
      canRedo: boolean;
      activity?: Activity;
    }
  | { type: 'error'; message: string; requestId?: string }
  | { type: 'done'; requestId: string }
  | { type: 'players'; players: PlayerInfo[]; you?: string }
  | { type: 'prompts'; prompts: PlayerPrompt[] }
  | { type: 'asked'; prompt: PlayerPrompt; to: string[]; requestId?: string }
  | { type: 'events'; events: TableEvent[]; next: number; missed?: boolean }
  | { type: 'project'; view: { project: string; name: string; table: string; version: number } }
  | { type: 'problems'; problems: string[] }
  | { type: 'playtest'; playtest?: { id: string; started: string; notes: number } }
  | { type: 'moved'; table: string }
  | { type: 'pointed'; player: string; at: [number, number]; surface?: string }
  | { type: 'looking'; look?: { pile: string; top?: number; cards: Piece[] } }
  | { type: 'lookers'; lookers: { player: string; pile: string; top?: number }[] }
  | { type: 'snapshot-request'; id: string; surface?: string }
  | { type: 'render-request'; id: string; component: unknown };
