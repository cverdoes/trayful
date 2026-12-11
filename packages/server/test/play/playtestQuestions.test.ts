import { appendFile, cp, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { PlaytestLine } from '@trayful/formats';
import { afterEach, describe, expect, it } from 'vitest';
import { playtestFiles, readPlaytest } from '../../src/play/playtestFiles.js';
import { QUESTIONS_FROM } from '../../src/play/playtestQuestions.js';
import { readPlaytestLog, summarize } from '../../src/play/playtestReading.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

let workspace: Workspace | undefined;
afterEach(async () => {
  await workspace?.close();
  workspace = undefined;
});

/** A copy of Harvest Moon, without its saved tables, with more in its manifest if given. */
async function scratchProject(manifest = ''): Promise<string> {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-questions-')), 'game');
  await cp(examplePath('harvest-moon'), dir, {
    recursive: true,
    filter: (src) => path.basename(src) !== 'tables',
  });
  if (manifest) await appendFile(path.join(dir, 'trayful.yaml'), `\n${manifest}\n`);
  return dir;
}

async function open(dir: string): Promise<Workspace> {
  workspace = await Workspace.open(dir, { seed: 1, watch: false, saveDelayMs: 0 });
  return workspace;
}

async function onlyLog(dir: string): Promise<PlaytestLine[]> {
  const [log] = await playtestFiles(dir);
  return readPlaytest(log!.file);
}

/** The ids of the playtest questions a player has still to answer, in order. */
function questionsFor(ws: Workspace, player: string): string[] {
  return ws.active.prompts
    .waitingFor(player)
    .filter((prompt) => prompt.from === QUESTIONS_FROM)
    .map((prompt) => prompt.id);
}

const move = {
  type: 'command' as const,
  command: { type: 'move' as const, ids: ['coins'], by: [10, 0] as [number, number] },
};

/** Waits for the answers given so far to be in the log. */
async function written(ws: Workspace): Promise<void> {
  await ws.active.playtests.close();
}

describe('questions at the end of a playtest', () => {
  it('are asked of the people who played, and their answers go into the log', async () => {
    const dir = await scratchProject();
    const ws = await open(dir);
    const { player: anna } = await ws.players.join('Anna', 'guest');
    const { player: bo } = await ws.players.join('Bo', 'guest');
    await ws.startPlaytest(ws.active);
    ws.active.handle(move, anna.id);
    const agent = await ws.players.agent('Claude');
    ws.active.handle(move, agent.id);
    ws.active.handle({ type: 'note', text: 'Fun' }, bo.id);
    await ws.active.playtests.end(anna.id);

    const [rating, confusing, change] = questionsFor(ws, anna.id);
    expect(questionsFor(ws, bo.id)).toEqual([rating, confusing, change]);
    expect(questionsFor(ws, agent.id)).toEqual([]);
    expect(ws.active.prompts.status(rating!).prompt).toMatchObject({
      kind: 'choice',
      title: 'Question 1 of 3',
      text: 'How much did you enjoy it? From 1 (not at all) to 5 (very much).',
    });
    expect(ws.active.prompts.status(confusing!).prompt).toMatchObject({ kind: 'text' });

    const answer = (player: string, prompt: string, value: unknown) =>
      ws.active.handle({ type: 'answer', prompt, answer: value } as never, player);
    answer(anna.id, rating!, ['4']);
    answer(bo.id, rating!, ['5']);
    answer(anna.id, confusing!, 'The coins');
    await written(ws);

    const lines = await onlyLog(dir);
    expect(lines.map((l) => l.kind).slice(-5)).toEqual([
      'questions',
      'end',
      'answer',
      'answer',
      'answer',
    ]);
    expect(lines.find((l) => l.kind === 'questions')).toMatchObject({
      to: [
        { id: anna.id, name: 'Anna' },
        { id: bo.id, name: 'Bo' },
      ],
      questions: [
        { prompt: rating, text: 'How much did you enjoy it?', answer: 'rating' },
        { prompt: confusing, answer: 'text' },
        { prompt: change, answer: 'text' },
      ],
    });
    expect(lines.at(-1)).toMatchObject({
      prompt: confusing,
      player: anna.id,
      name: 'Anna',
      answer: 'The coins',
    });
    expect(summarize('x', lines)).toMatchObject({ answers: 3, rating: 4.5 });

    const [log] = await playtestFiles(dir);
    const reading = await readPlaytestLog(dir, log!.id, { moves: false });
    expect(reading.questions).toEqual([
      {
        text: 'How much did you enjoy it?',
        answer: 'rating',
        answers: [
          { name: 'Anna', value: 4 },
          { name: 'Bo', value: 5 },
        ],
        average: 4.5,
      },
      {
        text: 'Was anything confusing?',
        answer: 'text',
        answers: [{ name: 'Anna', value: 'The coins' }],
      },
      { text: 'What would you change first?', answer: 'text', answers: [] },
    ]);
    expect(reading.timeline.map((e) => e.text)).toContain('Anna and Bo were asked 3 questions');
  });

  it('are the project’s own when it has some, and anonymous when it says so', async () => {
    const dir = await scratchProject(
      [
        'playtest:',
        '  anonymous: true',
        '  questions:',
        '    - text: Which round dragged?',
        '      answer: choice',
        '      options: [First, Middle, Last]',
      ].join('\n'),
    );
    const ws = await open(dir);
    const { player: anna } = await ws.players.join('Anna', 'guest');
    await ws.startPlaytest(ws.active, anna.id);
    await ws.active.playtests.end();

    const [which] = questionsFor(ws, anna.id);
    expect(ws.active.prompts.status(which!).prompt).toMatchObject({
      kind: 'choice',
      title: 'Question 1 of 1',
      options: [
        { id: '1', label: 'First' },
        { id: '2', label: 'Middle' },
        { id: '3', label: 'Last' },
      ],
    });
    ws.active.handle({ type: 'answer', prompt: which!, answer: ['3'] }, anna.id);
    await written(ws);

    const lines = await onlyLog(dir);
    expect(lines.find((l) => l.kind === 'questions')).toMatchObject({ anonymous: true });
    const answer = lines.at(-1);
    expect(answer).toMatchObject({ kind: 'answer', prompt: which, answer: 'Last' });
    expect(answer).not.toHaveProperty('player');
    expect(answer).not.toHaveProperty('name');
  });

  it('are not asked when the project asks none, or nobody played', async () => {
    const none = await scratchProject('playtest:\n  questions: []');
    let ws = await open(none);
    const { player: anna } = await ws.players.join('Anna', 'guest');
    await ws.startPlaytest(ws.active, anna.id);
    await ws.active.playtests.end();
    expect(questionsFor(ws, anna.id)).toEqual([]);
    expect((await onlyLog(none)).map((l) => l.kind)).toEqual(['start', 'end']);
    await ws.close();

    const alone = await scratchProject();
    ws = await open(alone);
    await ws.startPlaytest(ws.active);
    ws.active.handle(move, (await ws.players.agent('Claude')).id);
    await ws.active.playtests.end();
    expect((await onlyLog(alone)).map((l) => l.kind)).toEqual(['start', 'change', 'end']);
  });

  it('can still be answered after a restart, into the same log', async () => {
    const dir = await scratchProject();
    let ws = await open(dir);
    const { player: anna } = await ws.players.join('Anna', 'guest');
    await ws.startPlaytest(ws.active, anna.id);
    await ws.active.playtests.end();
    await ws.close();

    ws = await open(dir);
    const [rating] = questionsFor(ws, anna.id);
    expect(rating).toBeDefined();
    ws.active.handle({ type: 'answer', prompt: rating!, answer: ['2'] }, anna.id);
    await written(ws);
    expect((await onlyLog(dir)).at(-1)).toMatchObject({
      kind: 'answer',
      prompt: rating,
      name: 'Anna',
      answer: 2,
    });
  });
});
