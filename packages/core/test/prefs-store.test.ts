import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearResume, readKitoPrefs, readResume, writeKitoPrefs, writeResume } from '../src/core/prefs';
import { Store } from '../src/core/store';

describe('preferences', () => {
  beforeEach(() => localStorage.clear());

  it('merges patches', () => {
    writeKitoPrefs({ volume: 0.4 });
    writeKitoPrefs({ rate: 1.5 });
    expect(readKitoPrefs()).toEqual({ volume: 0.4, rate: 1.5 });
  });

  it('survives corrupted storage', () => {
    localStorage.setItem('kito:prefs:v1', '{nope');
    expect(readKitoPrefs()).toEqual({});
  });
});

describe('resume positions', () => {
  beforeEach(() => localStorage.clear());

  it('only resumes meaningful positions', () => {
    writeResume('a', 120, 600);
    expect(readResume('a')).toBe(120);
    writeResume('b', 5, 600);
    expect(readResume('b')).toBeNull();
    writeResume('c', 590, 600);
    expect(readResume('c')).toBeNull();
  });

  it('scales the margins down for short videos', () => {
    writeResume('short', 12, 24);
    expect(readResume('short')).toBe(12);
    writeResume('short-end', 22.5, 24);
    expect(readResume('short-end')).toBeNull();
  });

  it('drops the entry when the video is (almost) finished', () => {
    writeResume('a', 120, 600);
    writeResume('a', 595, 600);
    expect(readResume('a')).toBeNull();
    writeResume('b', 120, 600);
    clearResume('b');
    expect(readResume('b')).toBeNull();
  });

  it('keeps at most 200 entries, evicting the oldest', () => {
    const now = vi.spyOn(Date, 'now');
    for (let i = 0; i < 205; i++) {
      now.mockReturnValue(1_000 + i);
      writeResume(`k${i}`, 100, 1000);
    }
    now.mockRestore();
    expect(readResume('k0')).toBeNull();
    expect(readResume('k4')).toBeNull();
    expect(readResume('k5')).toBe(100);
    expect(readResume('k204')).toBe(100);
  });
});

describe('Store', () => {
  it('notifies only subscribers of changed keys', () => {
    const store = new Store({ a: 1, b: 'x', c: false });
    const onA = vi.fn();
    const onAll = vi.fn();
    store.on(['a'], onA);
    store.on(null, onAll);
    store.set({ b: 'y' });
    expect(onA).not.toHaveBeenCalled();
    expect(onAll).toHaveBeenCalledTimes(1);
    store.set({ a: 2, c: false });
    expect(onA).toHaveBeenCalledTimes(1);
    expect(onAll).toHaveBeenCalledTimes(2);
    store.set({ a: 2 });
    expect(onA).toHaveBeenCalledTimes(1);
  });

  it('unsubscribes', () => {
    const store = new Store({ a: 1 });
    const fn = vi.fn();
    const off = store.on(['a'], fn);
    off();
    store.set({ a: 3 });
    expect(fn).not.toHaveBeenCalled();
  });
});
