// The questions players answer when a playtest ends. They are asked as ordinary player
// prompts, which stay open and are kept with the table, so a tester who already left
// can answer later; each answer is appended to the finished log as it comes in.
import { appendFile } from 'node:fs/promises';
import type { PromptAnswer, PromptRequest, TableEvent } from '@trayful/core';
import type { PlaytestLine, PlaytestQuestion, ResolvedProject } from '@trayful/formats';
import type { EventFeed } from './feed.js';
import { playtestFiles, readPlaytest } from './playtestFiles.js';
import type { PromptBoard } from './prompts.js';

/** Who the questions come from, as players see it; it also marks them after a restart. */
export const QUESTIONS_FROM = 'Playtest';

/** Asked when a project says nothing else. */
const DEFAULT_QUESTIONS: readonly PlaytestQuestion[] = [
  { text: 'How much did you enjoy it?', answer: 'rating' },
  { text: 'Was anything confusing?' },
  { text: 'What would you change first?' },
];

const RATINGS = ['1', '2', '3', '4', '5'];

type QuestionsLine = Extract<PlaytestLine, { kind: 'questions' }>;
type Asked = QuestionsLine['questions'][number];

/** What asking needs of the table. */
export interface QuestionsTable {
  readonly project: ResolvedProject;
  readonly tableName: string;
  readonly events: EventFeed;
  readonly prompts: PromptBoard;
}

/** A question waiting for answers, and the log they go to. */
interface Waiting {
  question: Asked;
  anonymous: boolean;
  names: ReadonlyMap<string, string>;
  file: Promise<string>;
}

/** Asks the questions at the end of each playtest, and writes the answers as they come. */
export class PlaytestQuestions {
  private waiting = new Map<string, Waiting>();
  private writing: Promise<void> = Promise.resolve();
  private readonly stopListening: () => void;

  constructor(private readonly table: QuestionsTable) {
    this.stopListening = table.events.listen((event) => this.heard(event));
  }

  /**
   * Asks the people who played the project's questions, one prompt each, and gives the
   * line that records them; nothing when there is nobody to ask or nothing to ask.
   * `file` is where the log will be once the playtest has ended.
   */
  ask(people: readonly { id: string; name: string }[], file: Promise<string>) {
    const settings = this.table.project.manifest.playtest;
    const questions = settings?.questions ?? DEFAULT_QUESTIONS;
    if (!people.length || !questions.length) return undefined;
    const to = people.map((p) => p.id);
    const asked = questions.map((question, i) => {
      const request = promptFor(question, `Question ${i + 1} of ${questions.length}`);
      const { prompt } = this.table.prompts.ask(request, to, QUESTIONS_FROM);
      return {
        prompt: prompt.id,
        text: question.text,
        answer: question.answer ?? 'text',
        ...(question.options ? { options: question.options } : {}),
      } satisfies Asked;
    });
    const line: QuestionsLine = {
      kind: 'questions',
      at: new Date().toISOString(),
      questions: asked,
      to: people.map(({ id, name }) => ({ id, name })),
      ...(settings?.anonymous ? { anonymous: true } : {}),
    };
    this.follow(line, file);
    return line;
  }

  /** Writes the answers to these questions, or to those of them still open, to `file`. */
  private follow(line: QuestionsLine, file: Promise<string>, open?: ReadonlySet<string>): void {
    const names = new Map(line.to.map((p) => [p.id, p.name]));
    for (const question of line.questions) {
      if (open && !open.has(question.prompt)) continue;
      this.waiting.set(question.prompt, {
        question,
        anonymous: line.anonymous ?? false,
        names,
        file,
      });
    }
  }

  /**
   * After a restart: finds the logs of the questions still open at this table, so their
   * answers keep going to them. Reads logs only when such questions are open.
   */
  async restore(): Promise<void> {
    const open = new Set(
      this.table.prompts
        .saved()
        .filter((s) => s.prompt.from === QUESTIONS_FROM)
        .map((s) => s.prompt.id),
    );
    if (!open.size) return;
    for (const log of await playtestFiles(this.table.project.dir)) {
      if (log.recording) continue;
      const lines = await readPlaytest(log.file).catch(() => []);
      if (lines[0]?.kind !== 'start' || lines[0].table !== this.table.tableName) continue;
      for (const line of lines) {
        if (line.kind === 'questions') this.follow(line, Promise.resolve(log.file), open);
      }
    }
  }

  /** Stops listening, and writes the answers in so far. */
  async close(): Promise<void> {
    this.stopListening();
    await this.writing;
  }

  private heard(event: TableEvent): void {
    if (event.kind === 'prompt-closed') this.waiting.delete(event.prompt);
    if (event.kind !== 'answered') return;
    const waiting = this.waiting.get(event.prompt);
    if (!waiting) return;
    const { question, anonymous, names, file } = waiting;
    const line: PlaytestLine = {
      kind: 'answer',
      at: event.at,
      prompt: question.prompt,
      ...(anonymous ? {} : { player: event.player, name: names.get(event.player) ?? event.player }),
      answer: answerOf(question, event.answer),
    };
    this.writing = this.writing
      .then(async () => appendFile(await file, JSON.stringify(line) + '\n'))
      // An answer that cannot be written must not stop the ones after it.
      .catch(() => undefined);
  }
}

/** The prompt that asks a question: a choice for a rating or options, else a line of text. */
function promptFor(question: PlaytestQuestion, title: string): PromptRequest {
  if (question.answer === 'rating') {
    const options = RATINGS.map((id) => ({ id, label: id }));
    return {
      kind: 'choice',
      title,
      text: `${question.text} From 1 (not at all) to 5 (very much).`,
      options,
    };
  }
  if (question.answer === 'choice' && question.options) {
    const options = question.options.map((label, i) => ({ id: String(i + 1), label }));
    return { kind: 'choice', title, text: question.text, options };
  }
  return { kind: 'text', title, text: question.text };
}

/** An answer as the log keeps it: the rating as a number, the option by its words. */
function answerOf(question: Asked, answer: PromptAnswer): number | string {
  const words = wordsOf(question, answer);
  return question.answer === 'rating' ? Number(words) : words;
}

function wordsOf(question: Asked, answer: PromptAnswer): string {
  if (!Array.isArray(answer)) return String(answer);
  const picked = answer[0] ?? '';
  return question.answer === 'choice' ? (question.options?.[Number(picked) - 1] ?? picked) : picked;
}
