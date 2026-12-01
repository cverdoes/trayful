import { describe, expect, it } from 'vitest';
import { PlaytestSettings } from '../../src/schemas/project.js';

describe('playtest settings in trayful.yaml', () => {
  it('take questions answered with a rating, in words or by choosing an option', () => {
    const settings = {
      anonymous: true,
      questions: [
        { text: 'How much did you enjoy it?', answer: 'rating' },
        { text: 'Which round dragged?', answer: 'choice', options: ['First', 'Last'] },
        { text: 'What would you change first?' },
      ],
    };
    expect(PlaytestSettings.parse(settings)).toEqual(settings);
  });

  it('give options exactly to a choice', () => {
    const parse = (question: object) => PlaytestSettings.safeParse({ questions: [question] });
    expect(parse({ text: 'Which?', answer: 'choice' }).success).toBe(false);
    expect(parse({ text: 'How?', options: ['A', 'B'] }).success).toBe(false);
    expect(parse({ text: 'Which?', answer: 'choice', options: ['Only'] }).success).toBe(false);
    expect(parse({ text: '' }).success).toBe(false);
  });
});
