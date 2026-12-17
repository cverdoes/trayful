import { describe, expect, it } from 'vitest';
import { CommandError, isCommandType, parseCommand } from '../../src/commands/index.js';

describe('reading a command sent as JSON', () => {
  it('passes a well-formed command through', () => {
    const command = { type: 'move', ids: ['coins'], to: [10, 20], face: 'down' };
    expect(parseCommand(command)).toEqual(command);
  });

  it('reads every kind of target', () => {
    for (const to of [[0, 0], 'hand:ann', 'surface:red', 'main-board/market/2']) {
      expect(parseCommand({ type: 'draw', from: 'deck', to })).toEqual({
        type: 'draw',
        from: 'deck',
        to,
      });
    }
  });

  it('drops fields a command does not have', () => {
    expect(parseCommand({ type: 'shuffle', id: 'deck', secret: 1 })).toEqual({
      type: 'shuffle',
      id: 'deck',
    });
  });

  it.each([
    ['not an object', 'roll', 'A command is a JSON object with a "type".'],
    ['no type', { id: 'coins' }, 'A command is a JSON object with a "type".'],
    ['an unknown type', { type: 'teleport' }, 'Unknown command "teleport".'],
    ['a type from the prototype', { type: 'toString' }, 'Unknown command "toString".'],
    ['a missing field', { type: 'roll' }, 'The "roll" command is not right: id:'],
    ['ids that are not a list', { type: 'flip', ids: 'coins' }, 'ids: expected array'],
    ['a position with three numbers', { type: 'arrange', ids: ['a'], at: [[0, 0, 0]] }, 'at[0]'],
    ['a target that is neither', { type: 'draw', from: 'deck', to: 3 }, 'The "draw" command'],
    ['a face that is not a side', { type: 'take', id: 'a', to: [0, 0], face: 'left' }, 'face'],
    ['a layout it does not know', { type: 'layout', id: 'deck', layout: 'heap' }, 'layout'],
    ['an order that is not a list', { type: 'order', id: 'deck', items: 'all' }, 'items'],
  ])('refuses %s', (_, value, message) => {
    expect(() => parseCommand(value)).toThrow(CommandError);
    expect(() => parseCommand(value)).toThrow(message);
  });

  it('knows the command types and nothing else', () => {
    expect(isCommandType('endTurn')).toBe(true);
    expect(isCommandType('constructor')).toBe(false);
    expect(isCommandType(1)).toBe(false);
  });
});
