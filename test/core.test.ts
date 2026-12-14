import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear, configure, hide, mask, resolveTarget, show } from '../src';

let panel: HTMLDivElement;
const overlay = () => panel.querySelector<HTMLElement>(':scope > .frost');

beforeEach(() => {
  panel = document.createElement('div');
  panel.id = 'panel';
  panel.innerHTML = '<button>Continue</button><span inert="keep">Locked</span>';
  document.body.append(panel);
});

afterEach(() => {
  clear(panel);
  clear('body');
  panel.remove();
  vi.useRealTimers();
});

describe('targets', () => {
  it('resolves selectors, XPath and nested framework refs', () => {
    for (const target of [panel, '#panel', 'xpath://div[@id="panel"]',
      { nativeElement: panel }, { current: panel }, { value: { $el: panel } }]) {
      expect(resolveTarget(target)).toBe(panel);
    }
    expect(resolveTarget('xpath://text()')).toBeUndefined();
    expect(resolveTarget('#')).toBeUndefined();
    expect(resolveTarget({ current: null })).toBeUndefined();
    expect(resolveTarget(undefined)).toBeUndefined();
  });

  it('uses one full-page overlay for body, document and document.body', () => {
    const releases = ['body', document, document.body].map((target) => show(target));
    expect(document.querySelectorAll('body > .frost--page')).toHaveLength(1);
    releases[0]();
    releases[1]();
    expect(document.querySelector('body > .frost--page')).not.toBeNull();
    releases[2]();
    expect(document.querySelector('body > .frost--page')).toBeNull();
  });

  it('treats a missing element as a no-op instead of masking the page', () => {
    show(document.querySelector<HTMLElement>('#missing'))();
    show(null);
    expect(document.querySelector('.frost')).toBeNull();
  });
});

describe('mask lifecycle', () => {
  it('counts each acquisition and makes cleanup idempotent', () => {
    hide(panel);
    const first = show(panel);
    const second = show('#panel');
    const mounted = overlay();
    expect(mounted).not.toBeNull();
    expect(panel.querySelectorAll('.frost')).toHaveLength(1);
    first();
    first();
    expect(overlay()).toBe(mounted);
    second();
    expect(overlay()).toBeNull();
  });

  it('does not let callbacks from a cleared or timed-out mask release another', () => {
    vi.useFakeTimers();
    const first = show(panel);
    clear(panel);
    const second = show(panel, { timeout: 30 });
    show(panel);
    first();
    expect(overlay()).not.toBeNull();
    vi.advanceTimersByTime(30);
    second();
    expect(overlay()).not.toBeNull();
    hide(panel);
    expect(overlay()).toBeNull();
  });

  it('preserves promise identity and waits for concurrent success and failure', async () => {
    let reject!: (error: Error) => void;
    const failed = new Promise<void>((_, fail) => { reject = fail; });
    const success = Promise.resolve('ok');
    expect(mask(panel, success)).toBe(success);
    expect(mask(panel, failed)).toBe(failed);
    await success;
    expect(overlay()).not.toBeNull();
    reject(new Error('failed'));
    await expect(failed).rejects.toThrow('failed');
    expect(overlay()).toBeNull();
  });

  it('restores inline styles and ARIA, and keeps moved content accessible', async () => {
    const original = 'color:red; min-height: 26px !important;';
    panel.setAttribute('style', original);
    panel.setAttribute('aria-busy', 'false');
    const done = show(panel, { minHeight: 90 });
    expect(panel.style.position).toBe('relative');
    expect(panel.style.minHeight).toBe('90px');
    expect(panel.getAttribute('aria-busy')).toBe('true');
    const button = panel.querySelector('button')!;
    expect(button.hasAttribute('inert')).toBe(true);
    button.remove();
    const added = document.createElement('input');
    panel.append(added);
    await Promise.resolve();
    expect(button.hasAttribute('inert')).toBe(false);
    expect(added.hasAttribute('inert')).toBe(true);
    done();
    expect(added.hasAttribute('inert')).toBe(false);
    expect(panel.querySelector('span')?.getAttribute('inert')).toBe('keep');
    expect(panel.style.cssText).toBe('color: red; min-height: 26px !important;');
    expect(panel.getAttribute('aria-busy')).toBe('false');
  });

  it('leaves no style attribute behind and never writes one, which a strict CSP would block', () => {
    const write = vi.spyOn(panel, 'setAttribute');
    show(panel, { minHeight: 40 })();
    expect(write.mock.calls.some(([name]) => name === 'style')).toBe(false);
    expect(panel.hasAttribute('style')).toBe(false);
  });

  it('keeps the overlay on the visible part of a scrolled target', () => {
    panel.scrollTop = 120;
    const done = show(panel);
    expect(overlay()!.style.inset).toBe('120px 0px -120px 0px');
    panel.scrollTop = 0;
    panel.dispatchEvent(new Event('scroll'));
    expect(overlay()!.style.inset).toBe('');
    done();
  });

  it('returns focus to the control that had it before masking', () => {
    const button = panel.querySelector('button')!;
    button.focus();
    const done = show(panel);
    button.blur();
    done();
    expect(document.activeElement).toBe(button);
  });

  it('injects styles into the shadow root of a target inside one', () => {
    const host = document.body.appendChild(document.createElement('div'));
    const root = host.attachShadow({ mode: 'open' });
    const inner = root.appendChild(document.createElement('section'));
    show(inner)();
    expect(root.querySelectorAll('style')).toHaveLength(1);
    host.remove();
  });

  it('does not override a non-static position or erase unrelated updates', () => {
    panel.style.position = 'sticky';
    const done = show(panel, { minHeight: 50 });
    expect(panel.style.position).toBe('sticky');
    panel.style.color = 'red';
    done();
    expect(panel.style.minHeight).toBe('');
    expect(panel.style.color).toBe('red');
  });

  it('skips flickers and waits for minimum visible time', () => {
    vi.useFakeTimers();
    show(panel, { delay: 20 })();
    vi.advanceTimersByTime(20);
    expect(overlay()).toBeNull();
    const done = show(panel, { delay: 20, minDuration: 50 });
    vi.advanceTimersByTime(19);
    expect(overlay()).toBeNull();
    vi.advanceTimersByTime(1);
    const mounted = overlay();
    expect(mounted).not.toBeNull();
    done();
    vi.advanceTimersByTime(49);
    expect(overlay()).toBe(mounted);
    const finish = show(panel);
    vi.advanceTimersByTime(1);
    expect(overlay()).toBe(mounted);
    finish();
    expect(overlay()).toBeNull();
  });

  it('scrolls only when the target is outside the viewport', () => {
    const scroll = vi.fn();
    panel.scrollIntoView = scroll;
    const rect = vi.spyOn(panel, 'getBoundingClientRect');
    rect.mockReturnValue(new DOMRect(1, 1, 30, 30));
    show(panel, { scrollIntoView: true })();
    expect(scroll).not.toHaveBeenCalled();
    rect.mockReturnValue(new DOMRect(1, window.innerHeight + 1, 30, 30));
    show(panel, { scrollIntoView: true })();
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  });

  it.each([false, true])('scrolls nested containers and the window (reduced motion: %s)', (reducedMotion) => {
    const outer = document.body.appendChild(document.createElement('div'));
    const inner = outer.appendChild(document.createElement('div'));
    inner.append(panel);
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('matchMedia', () => ({ matches: reducedMotion }));
    const frame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => frames.push(callback));
    const clock = vi.spyOn(window.performance, 'now').mockReturnValue(100);
    const startY = window.scrollY;
    vi.stubGlobal('scrollY', startY);
    const scrollWindow = (top: number) => Object.assign(window, { scrollY: top });
    const viewport = vi.spyOn(window, 'scrollTo')
      .mockImplementation((options?: ScrollToOptions | number, y = 0) => {
        scrollWindow(typeof options === 'number' ? y : options?.top ?? 0);
      });
    for (const container of [inner, outer]) {
      container.scrollTo = (options?: ScrollToOptions | number, y: number = 0) => {
        container.scrollLeft = typeof options === 'number' ? options : options?.left ?? 0;
        container.scrollTop = typeof options === 'number' ? y : options?.top ?? 0;
      };
    }
    panel.scrollIntoView = vi.fn(() => {
      inner.scrollLeft = 60;
      outer.scrollTop = 120;
      scrollWindow(startY + 200);
    });
    vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, window.innerHeight + 1, 30, 30));
    const positions = () => [inner.scrollLeft, outer.scrollTop, window.scrollY - startY];
    try {
      show(panel, { scrollIntoView: true });
      if (reducedMotion) {
        expect(positions()).toEqual([60, 120, 200]);
        expect(frame).not.toHaveBeenCalled();
      } else {
        expect(positions()).toEqual([0, 0, 0]);
        frames.shift()!(187.5);
        expect(positions()).toEqual([9.375, 18.75, 31.25]);
        frames.shift()!(275);
        expect(positions()).toEqual([30, 60, 100]);
        frames.shift()!(450);
        expect(positions()).toEqual([60, 120, 200]);
        expect(frames).toHaveLength(0);
      }
    } finally {
      clear(panel);
      outer.remove();
      viewport.mockRestore();
      clock.mockRestore();
      frame.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('renders a Material circular arc by default', () => {
    show(panel);
    const indicator = overlay()?.querySelector('.frost__indicator--material-circular');
    expect(indicator?.getAttribute('aria-hidden')).toBe('true');
    expect(indicator?.querySelector('svg circle')?.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(overlay()?.getAttribute('aria-label')).toBe('Loading');
  });

  it('keeps the linear indicator at the edge without an empty center badge', () => {
    const release = show(panel, { theme: 'material-linear' });
    expect(overlay()?.querySelector(':scope > .frost__indicator--material-linear')).not.toBeNull();
    expect(overlay()?.querySelector('.frost__status')).toBeNull();
    release();
    show(panel, { theme: 'material-linear', text: 'Connecting' });
    expect(overlay()?.querySelector('.frost__status')?.textContent).toBe('Connecting');
  });

  it('groups the centered indicator and text but leaves custom renderers unwrapped', () => {
    const release = show(panel, { text: 'Saving' });
    const status = overlay()?.querySelector('.frost__status');
    expect(status?.querySelector('.frost__indicator')).not.toBeNull();
    expect(status?.textContent).toBe('Saving');
    release();
    show(panel, { render: () => document.createElement('strong') });
    expect(overlay()?.firstElementChild?.tagName).toBe('STRONG');
  });

  it('renders the skeleton indicator when selected', () => {
    show(panel, { theme: 'skeleton' });
    expect(overlay()?.querySelectorAll('.frost__indicator--skeleton > span')).toHaveLength(3);
  });

  it('renders text and accessible labels as literal strings', () => {
    const text = '<b>Waiting</b>';
    const label = 'Waiting "now" <span>';
    show(panel, { text, label });
    expect(overlay()?.textContent).toBe(text);
    expect(overlay()?.querySelector('b')).toBeNull();
    expect(overlay()?.getAttribute('aria-label')).toBe(label);
  });

  it('supports disabling style injection and setting a nonce in a fresh document', () => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    const doc = frame.contentDocument!;
    try {
      configure({ nonce: 'test-nonce', injectStyles: false });
      show(doc)();
      expect(doc.head.querySelector('style')).toBeNull();

      configure({ injectStyles: true });
      show(doc)();
      show(doc)();
      const styles = doc.head.querySelectorAll('style');
      expect(styles).toHaveLength(1);
      expect(styles[0].nonce).toBe('test-nonce');
    } finally {
      clear(doc);
      frame.remove();
      configure({ nonce: undefined, injectStyles: undefined });
    }
  });

  it('applies defaults, labels and custom renderers', () => {
    configure({ theme: 'dots' });
    try {
      show(panel, { text: '<b>Waiting</b>' });
      expect(overlay()?.querySelectorAll('.frost__indicator--dots span')).toHaveLength(3);
      expect(overlay()?.textContent).toBe('<b>Waiting</b>');
      hide(panel);
      const renderer = vi.fn(() => '<strong>Custom</strong>');
      show(panel, { render: renderer, label: 'Syncing', className: 'custom' });
      expect(renderer).toHaveBeenCalledWith(panel);
      expect(overlay()?.querySelector('strong')?.textContent).toBe('Custom');
      expect(overlay()?.getAttribute('aria-label')).toBe('Syncing');
      expect(overlay()?.classList.contains('custom')).toBe(true);
    } finally {
      configure({ theme: undefined });
    }
  });
});
