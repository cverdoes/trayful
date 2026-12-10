// The playtest a table is recording, if any: started and ended by people or agents,
// picked up again after a restart, fed every change and note, and the questions asked
// when it ends.
import {
  CommandError,
  type HistoryStep,
  type ServerMessage,
  type TableEvent,
  type TableState,
} from '@trayful/core';
import {
  Playtest,
  type EndedPlaytest,
  type PlaytestStartOptions,
  type PlaytestTable,
} from './playtest.js';
import { PlaytestError } from './playtestFiles.js';
import { PlaytestQuestions } from './playtestQuestions.js';

type ChangeEvent = Extract<TableEvent, { kind: 'changed' }>;

/**
 * The one playtest a table may be recording at a time: started and ended by people
 * or agents, picked up again after a restart, and fed every change.
 */
export class PlaytestRecorder {
  private recording: Playtest | undefined;
  private readonly questions: PlaytestQuestions;

  /** `announce` tells everyone at the table when a playtest starts or ends. */
  constructor(
    private readonly table: PlaytestTable,
    private readonly announce: (message: ServerMessage) => void = () => undefined,
  ) {
    this.questions = new PlaytestQuestions(table);
  }

  /** The playtest running now, if any. */
  get current(): Playtest | undefined {
    return this.recording;
  }

  /** What people at the table are told about the playtest running now. */
  get message(): ServerMessage {
    return { type: 'playtest', ...(this.recording ? { playtest: this.recording.status } : {}) };
  }

  /**
   * Picks up the playtest that was running when the server stopped, if there was one,
   * and the questions of ended ones that players have still to answer.
   */
  async resume(): Promise<void> {
    await this.questions.restore();
    this.recording = await Playtest.resume(this.table);
    if (this.recording) this.announce(this.message);
  }

  /** Starts recording. Throws if a playtest is running already, or its log cannot be written. */
  async start(options: PlaytestStartOptions = {}): Promise<Playtest> {
    if (this.recording) {
      throw new PlaytestError(`A playtest is already running at this table: ${this.recording.id}.`);
    }
    const playtest = Playtest.start(this.table, options);
    this.recording = playtest;
    try {
      await playtest.flush();
    } catch (err) {
      this.recording = undefined;
      throw err;
    }
    this.announce(this.message);
    return playtest;
  }

  /**
   * Ends the playtest running now, asking the people who played its questions, and
   * stops turns, so the table is freeform again. Throws if none runs.
   */
  async end(by?: string): Promise<EndedPlaytest> {
    const playtest = this.running();
    this.stopTurns(by);
    this.recording = undefined;
    this.announce(this.message);
    return playtest.end(by, this.questions.ask(playtest.people, playtest.finished));
  }

  /**
   * Stops the playtest running now and throws its log away: nobody is asked anything,
   * and turns stop. What was moved on the table stays. Throws if none runs.
   */
  async discard(by?: string): Promise<string> {
    const playtest = this.running();
    this.stopTurns(by);
    this.recording = undefined;
    this.announce(this.message);
    await playtest.discard();
    return playtest.id;
  }

  /**
   * Throws when a command would start keeping turns with no playtest running: turns
   * are kept while recording, and the table is freeform otherwise.
   */
  checkTurns(command: unknown, state: TableState): void {
    const type = (command as { type?: unknown } | undefined)?.type;
    if (type !== 'setTurn' || this.recording || state.turn) return;
    throw new CommandError('Turns are kept while a playtest records: start a playtest first.');
  }

  private running(): Playtest {
    if (!this.recording) throw new PlaytestError('No playtest is running at this table.');
    return this.recording;
  }

  /** Stops turns at the table, if anyone keeps them, as a change by `by`. */
  private stopTurns(by: string | undefined): void {
    if (this.table.engine.state.turn) this.table.act(by, { type: 'stopTurns' });
  }

  changed(event: ChangeEvent, command: HistoryStep, state: TableState): void {
    this.recording?.changed(event, command, state);
  }

  /** Records a note, and tells the table how many there are now. Throws if no playtest runs. */
  note(player: string | undefined, text: unknown, about: unknown): void {
    if (!player) throw new PlaytestError('Join the table to add a note.');
    if (!this.recording) throw new PlaytestError('Notes are kept only while a playtest runs.');
    if (typeof text !== 'string') throw new PlaytestError('A note needs its text.');
    const ids = Array.isArray(about) ? about.filter((id) => typeof id === 'string') : [];
    this.recording.note(player, text, ids);
    this.announce(this.message);
  }

  projectChanged(fingerprint?: string): void {
    this.recording?.projectChanged(fingerprint);
  }

  /** Writes what is left; a running playtest picks up again when the table next opens. */
  async close(): Promise<void> {
    await this.recording?.close();
    await this.questions.close();
  }
}
