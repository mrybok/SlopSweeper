import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  browserStorage,
  loadChoice,
  readItem,
  readJson,
  readRecords,
  removeItem,
  writeItem,
  writeRecords,
} from './storage';
import { blockedStorage, memoryStore } from './testing/storage';

const KEY = 'test:key';
const isColour = (value: unknown): value is 'red' | 'blue' =>
  value === 'red' || value === 'blue';
const wholeNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) ? value : null;

describe('browserStorage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is the storage of the browser, where there is one', () => {
    const { storage } = memoryStore();
    vi.stubGlobal('localStorage', storage);
    expect(browserStorage()).toBe(storage);
  });

  it('is null where there is none, and where asking for it throws', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(browserStorage()).toBeNull();

    vi.unstubAllGlobals();
    const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('blocked');
      },
    });
    try {
      expect(browserStorage()).toBeNull();
    } finally {
      if (before) Object.defineProperty(globalThis, 'localStorage', before);
      else Reflect.deleteProperty(globalThis, 'localStorage');
    }
  });
});

describe('storage', () => {
  it('reads, writes and removes one entry and no other', () => {
    const { storage, items } = memoryStore({ other: 'kept' });
    expect(readItem(storage, KEY)).toBeNull();
    writeItem(storage, KEY, 'value');
    expect(readItem(storage, KEY)).toBe('value');
    removeItem(storage, KEY);
    expect([...items]).toEqual([['other', 'kept']]);
  });

  it('remembers nothing without storage, and does not throw', () => {
    for (const storage of [null, blockedStorage]) {
      expect(readItem(storage, KEY)).toBeNull();
      expect(readJson(storage, KEY)).toBeNull();
      expect(() => writeItem(storage, KEY, 'value')).not.toThrow();
      expect(() => removeItem(storage, KEY)).not.toThrow();
      expect(loadChoice(storage, KEY, isColour, 'red')).toBe('red');
      expect(readRecords(storage, KEY, wholeNumber).size).toBe(0);
      expect(() =>
        writeRecords(storage, KEY, new Map([['a', 1]])),
      ).not.toThrow();
    }
  });

  it('reads JSON, and nothing from text that is not JSON', () => {
    expect(readJson(memoryStore({ [KEY]: '{"a":1}' }).storage, KEY)).toEqual({
      a: 1,
    });
    expect(readJson(memoryStore({ [KEY]: '{"a":' }).storage, KEY)).toBeNull();
  });

  it('loads a choice only when it is one of the values', () => {
    const holding = (value: string) => memoryStore({ [KEY]: value }).storage;
    expect(loadChoice(holding('blue'), KEY, isColour, 'red')).toBe('blue');
    expect(loadChoice(holding('green'), KEY, isColour, 'red')).toBe('red');
    expect(loadChoice(holding(''), KEY, isColour, 'red')).toBe('red');
  });

  it('keeps records in one entry, leaves malformed ones out, and removes the entry with the last', () => {
    const { storage, items } = memoryStore({
      [KEY]: '{"a":1,"b":"two","c":3}',
    });
    const records = readRecords(storage, KEY, wholeNumber);
    expect([...records]).toEqual([
      ['a', 1],
      ['c', 3],
    ]);
    records.delete('a');
    writeRecords(storage, KEY, records);
    expect(items.get(KEY)).toBe('{"c":3}');
    writeRecords(storage, KEY, new Map());
    expect(items.has(KEY)).toBe(false);
    // Not an object at all: no records.
    for (const stored of ['7', 'null', '"text"', 'nonsense']) {
      const other = memoryStore({ [KEY]: stored }).storage;
      expect(readRecords(other, KEY, wholeNumber).size, stored).toBe(0);
    }
  });
});
