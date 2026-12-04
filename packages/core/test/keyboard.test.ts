import { describe, expect, it } from 'vitest';
import { isEditable, keyToAction, shouldHandleKey, stepRate } from '../src/features/keyboard';

const key = (k: string, code?: string) => keyToAction({ key: k, code });
const event = (k: string, extra: Partial<KeyboardEvent> = {}) =>
  ({ key: k, defaultPrevented: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false, ...extra }) as KeyboardEvent;

describe('keyToAction (YouTube shortcuts)', () => {
  it('maps play/pause, seek and volume keys', () => {
    expect(key('k')).toEqual({ type: 'toggle' });
    expect(key(' ')).toEqual({ type: 'toggle' });
    expect(key('j')).toEqual({ type: 'seekBy', seconds: -10, ripple: true });
    expect(key('L')).toEqual({ type: 'seekBy', seconds: 10, ripple: true });
    expect(key('ArrowLeft')).toEqual({ type: 'seekBy', seconds: -5, ripple: true });
    expect(key('ArrowUp')).toEqual({ type: 'volumeBy', delta: 0.05 });
    expect(key('m')).toEqual({ type: 'mute' });
    expect(key('f')).toEqual({ type: 'fullscreen' });
    expect(key('t')).toEqual({ type: 'theater' });
    expect(key('c')).toEqual({ type: 'captions' });
    expect(key('<')).toEqual({ type: 'rate', direction: -1 });
    expect(key('>')).toEqual({ type: 'rate', direction: 1 });
    expect(key(',')).toEqual({ type: 'frame', direction: -1 });
    expect(key('?')).toEqual({ type: 'help' });
    expect(key('x')).toBeNull();
  });

  it('maps digits, including the AZERTY top row', () => {
    expect(key('3')).toEqual({ type: 'seekTo', fraction: 0.3 });
    expect(key('&', 'Digit1')).toEqual({ type: 'seekTo', fraction: 0.1 });
    expect(key('0', 'Numpad0')).toEqual({ type: 'seekTo', fraction: 0 });
    expect(key('End')).toEqual({ type: 'seekTo', fraction: 1 });
  });
});

describe('shouldHandleKey', () => {
  it('ignores modified, prevented and composing events', () => {
    const ctx = { target: null, insidePlayer: true, onPlayerControl: false };
    expect(shouldHandleKey(event('k', { ctrlKey: true }), ctx)).toBe(false);
    expect(shouldHandleKey(event('k', { metaKey: true }), ctx)).toBe(false);
    expect(shouldHandleKey(event('k', { defaultPrevented: true }), ctx)).toBe(false);
    expect(shouldHandleKey(event('k', { isComposing: true }), ctx)).toBe(false);
    expect(shouldHandleKey(event('k'), ctx)).toBe(true);
  });

  it('never steals keys typed in fields', () => {
    const input = document.createElement('input');
    const range = document.createElement('input');
    range.type = 'range';
    const textarea = document.createElement('textarea');
    expect(isEditable(input)).toBe(true);
    expect(isEditable(textarea)).toBe(true);
    expect(isEditable(range)).toBe(false);
    expect(shouldHandleKey(event('k'), { target: input, insidePlayer: false, onPlayerControl: false })).toBe(false);
  });

  it('keeps native keys on focused player controls but still handles letters', () => {
    const ctx = { target: document.createElement('button'), insidePlayer: true, onPlayerControl: true };
    expect(shouldHandleKey(event(' '), ctx)).toBe(false);
    expect(shouldHandleKey(event('ArrowLeft'), ctx)).toBe(false);
    expect(shouldHandleKey(event('k'), ctx)).toBe(true);
  });

  it('page mode: respects focused widgets and modals outside the player', () => {
    const button = document.createElement('button');
    document.body.append(button);
    expect(shouldHandleKey(event(' '), { target: button, insidePlayer: false, onPlayerControl: false })).toBe(false);
    expect(shouldHandleKey(event('k'), { target: button, insidePlayer: false, onPlayerControl: false })).toBe(true);
    expect(shouldHandleKey(event(' '), { target: document.body, insidePlayer: false, onPlayerControl: false })).toBe(true);

    const modal = document.createElement('div');
    modal.setAttribute('aria-modal', 'true');
    const inner = document.createElement('div');
    modal.append(inner);
    document.body.append(modal);
    expect(shouldHandleKey(event('k'), { target: inner, insidePlayer: false, onPlayerControl: false })).toBe(false);
  });
});

describe('stepRate', () => {
  it('steps through the menu speeds and clamps at the ends', () => {
    expect(stepRate(1, 1)).toBe(1.25);
    expect(stepRate(1, -1)).toBe(0.75);
    expect(stepRate(2, 1)).toBe(2);
    expect(stepRate(0.25, -1)).toBe(0.25);
    expect(stepRate(1.1, 1)).toBe(1.25);
    expect(stepRate(1.1, -1)).toBe(1);
  });
});
