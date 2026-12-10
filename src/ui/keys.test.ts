import { describe, expect, it } from 'vitest';
import { cursorAfter, isStep, modified } from './keys';

// 3 rows of 5:   0  1  2  3  4
//                5  6  7  8  9
//               10 11 12 13 14
const from = (key: string, at: number) => cursorAfter(key, at, 3, 5);

describe('cursorAfter', () => {
  it('moves one tile with the arrows', () => {
    expect(from('ArrowUp', 7)).toBe(2);
    expect(from('ArrowDown', 7)).toBe(12);
    expect(from('ArrowLeft', 7)).toBe(6);
    expect(from('ArrowRight', 7)).toBe(8);
  });

  it('stops at the edges and does not wrap', () => {
    expect(from('ArrowUp', 2)).toBe(2);
    expect(from('ArrowDown', 12)).toBe(12);
    expect(from('ArrowLeft', 5)).toBe(5);
    expect(from('ArrowRight', 9)).toBe(9);
  });

  it('goes to the ends of the row and of the column', () => {
    expect(from('Home', 8)).toBe(5);
    expect(from('End', 6)).toBe(9);
    expect(from('PageUp', 13)).toBe(3);
    expect(from('PageDown', 3)).toBe(13);
  });

  it('goes to the corners as U, I, J and K lie on the keyboard', () => {
    expect(from('u', 7)).toBe(0);
    expect(from('i', 7)).toBe(4);
    expect(from('j', 7)).toBe(10);
    expect(from('k', 7)).toBe(14);
  });

  it('has nowhere to go on a board of one row or one column', () => {
    expect(cursorAfter('ArrowUp', 2, 1, 4)).toBe(2);
    expect(cursorAfter('PageDown', 2, 1, 4)).toBe(2);
    expect(cursorAfter('k', 0, 1, 4)).toBe(3);
    expect(cursorAfter('ArrowRight', 2, 4, 1)).toBe(2);
    expect(cursorAfter('End', 2, 4, 1)).toBe(2);
    expect(cursorAfter('j', 0, 4, 1)).toBe(3);
  });

  it('leaves every other key alone', () => {
    for (const key of [
      ' ',
      'Enter',
      'f',
      '0',
      'h',
      't',
      'b',
      'n',
      'U',
      'Tab',
      'a',
    ]) {
      expect(from(key, 7), key).toBeNull();
    }
  });

  it('tells a step from a jump', () => {
    expect(isStep('ArrowLeft')).toBe(true);
    expect(isStep('Home')).toBe(false);
    expect(isStep('u')).toBe(false);
  });
});

const pressed = (held: Partial<KeyboardEvent>): KeyboardEvent =>
  ({
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    ...held,
  }) as KeyboardEvent;

describe('modified', () => {
  it('is a key with Ctrl, Alt or the command key held, and not with Shift', () => {
    expect(modified(pressed({}))).toBe(false);
    expect(modified(pressed({ shiftKey: true }))).toBe(false);
    expect(modified(pressed({ ctrlKey: true }))).toBe(true);
    expect(modified(pressed({ altKey: true }))).toBe(true);
    expect(modified(pressed({ metaKey: true }))).toBe(true);
  });
});
