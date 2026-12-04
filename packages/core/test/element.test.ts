import { beforeAll, describe, expect, it, vi } from 'vitest';
import { defineKitoPlayer, KitoPlayerElement } from '../src/element';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('<kito-player> (DOM smoke test)', () => {
  beforeAll(() => defineKitoPlayer());

  it('is idempotent to define', () => {
    expect(() => defineKitoPlayer()).not.toThrow();
    expect(customElements.get('kito-player')).toBe(KitoPlayerElement);
  });

  it('builds an accessible shadow UI with French labels by default', async () => {
    const el = document.createElement('kito-player');
    el.setAttribute('video-title', 'Leçon 1');
    document.body.append(el);
    await flush();
    const root = el.shadowRoot!;
    expect(root.querySelector('video')).not.toBeNull();
    expect(root.querySelector('.play')?.getAttribute('aria-label')).toBe('Lire');
    expect(root.querySelector('.progress')?.getAttribute('role')).toBe('slider');
    expect(root.querySelector('.title-text')?.textContent).toBe('Leçon 1');
    expect(el.tabIndex).toBe(0);
    el.remove();
  });

  it('switches language with the lang attribute (lazy dictionary) and i18n overrides', async () => {
    const el = document.createElement('kito-player');
    el.lang = 'en';
    document.body.append(el);
    await vi.waitFor(() => expect(el.shadowRoot!.querySelector('.play')?.getAttribute('aria-label')).toBe('Play'));
    el.i18n = { play: 'Go' };
    await flush();
    expect(el.shadowRoot!.querySelector('.play')?.getAttribute('aria-label')).toBe('Go');
    el.remove();
  });

  it('reflects theater mode and emits kito-theaterchange once per change', async () => {
    const el = document.createElement('kito-player');
    el.noPrefs = true;
    document.body.append(el);
    await flush();
    const events: boolean[] = [];
    el.addEventListener('kito-theaterchange', (e) => events.push(e.detail.theater));
    el.toggleTheater();
    await flush();
    expect(el.hasAttribute('theater')).toBe(true);
    el.theater = true;
    await flush();
    el.theater = false;
    await flush();
    expect(events).toEqual([true, false]);
    el.remove();
  });

  it('picks up properties set before the element was upgraded', async () => {
    const el = document.createElement('kito-player-late') as unknown as KitoPlayerElement & { videoTitle: string };
    el.videoTitle = 'Avant upgrade';
    document.body.append(el);
    defineKitoPlayer('kito-player-late');
    await flush();
    expect(el.shadowRoot?.querySelector('.title-text')?.textContent).toBe('Avant upgrade');
    el.remove();
  });
});
