import css from './style.css?inline';
import { resolveTarget, type Target } from './target';

export type Theme = 'material-circular' | 'material-linear' | 'skeleton' | 'spinner' | 'dots' | 'bar' | 'pulse';
export type Size = 'small' | 'medium' | 'large';

export interface Options {
  delay?: number;
  minDuration?: number;
  scrollIntoView?: boolean;
  text?: string;
  label?: string;
  size?: Size;
  minHeight?: number | string;
  theme?: Theme;
  render?: (target: HTMLElement) => HTMLElement | string;
  className?: string;
  timeout?: number;
  nonce?: string;
  injectStyles?: boolean;
}

type Timer = ReturnType<typeof setTimeout>;
type Ticket = { timer?: Timer };
type State = {
  tickets: Set<Ticket>;
  options: Options;
  shownAt?: number;
  delay?: Timer;
  removal?: Timer;
  cleanup?: () => void;
};

const active = new WeakMap<HTMLElement, State>();
const styles = new WeakSet<Node>();
let defaults: Options = {};
const noop = () => {};

export function configure(options: Options): void {
  defaults = { ...defaults, ...options };
}

function visible(el: HTMLElement): boolean {
  const view = el.ownerDocument.defaultView!;
  let { left, top, right, bottom } = el.getBoundingClientRect();
  left = Math.max(0, left);
  top = Math.max(0, top);
  right = Math.min(view.innerWidth, right);
  bottom = Math.min(view.innerHeight, bottom);
  for (let parent = el.parentElement; parent; parent = parent.parentElement) {
    const style = view.getComputedStyle(parent);
    const rect = parent.getBoundingClientRect();
    if (/auto|scroll|hidden|clip/.test(style.overflowX || style.overflow)) {
      left = Math.max(left, rect.left);
      right = Math.min(right, rect.right);
    }
    if (/auto|scroll|hidden|clip/.test(style.overflowY || style.overflow)) {
      top = Math.max(top, rect.top);
      bottom = Math.min(bottom, rect.bottom);
    }
  }
  return right > left && bottom > top;
}

function scrollToMask(el: HTMLElement): void {
  if (!el.scrollIntoView) return;
  const view = el.ownerDocument.defaultView!;
  const options = { block: 'nearest', inline: 'nearest', behavior: 'instant' } as const;
  if (!view.requestAnimationFrame || !view.matchMedia ||
      view.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.scrollIntoView(options);
    return;
  }

  const scrollers: (Element | Window)[] = [view];
  for (let parent = el.parentElement; parent; parent = parent.parentElement) {
    if (parent !== el.ownerDocument.scrollingElement) scrollers.push(parent);
  }
  const position = (scroller: Element | Window) => 'scrollX' in scroller
    ? { left: scroller.scrollX, top: scroller.scrollY }
    : { left: scroller.scrollLeft, top: scroller.scrollTop };
  const starts = scrollers.map(position);
  el.scrollIntoView(options);
  const ends = scrollers.map(position);
  const moves = scrollers.flatMap((scroller, index) => {
    const start = starts[index];
    const end = ends[index];
    if (start.left === end.left && start.top === end.top) return [];
    scroller.scrollTo({ ...start, behavior: 'instant' });
    return [{ scroller, start, end }];
  });
  if (!moves.length) return;

  const started = view.performance.now();
  const duration = 350;
  const animate = (now: number) => {
    const progress = Math.max(0, Math.min((now - started) / duration, 1));
    const eased = progress * progress * (3 - 2 * progress);
    for (const { scroller, start, end } of moves) {
      scroller.scrollTo({
        left: start.left + (end.left - start.left) * eased,
        top: start.top + (end.top - start.top) * eased,
        behavior: 'instant',
      });
    }
    if (progress < 1) view.requestAnimationFrame(animate);
  };
  view.requestAnimationFrame(animate);
}

function createIndicator(doc: Document, theme: Theme): HTMLElement {
  const indicator = doc.createElement('span');
  indicator.className = 'frost__indicator frost__indicator--' + theme;
  indicator.setAttribute('aria-hidden', 'true');

  if (theme === 'material-circular') {
    const svgNamespace = 'http://www.w3.org/2000/svg';
    const svg = doc.createElementNS(svgNamespace, 'svg');
    svg.setAttribute('viewBox', '0 0 48 48');
    const arc = doc.createElementNS(svgNamespace, 'circle');
    arc.setAttribute('cx', '24');
    arc.setAttribute('cy', '24');
    arc.setAttribute('r', '20');
    arc.setAttribute('pathLength', '100');
    svg.append(arc);
    indicator.append(svg);
  } else if (theme === 'dots' || theme === 'skeleton') {
    for (let i = 0; i < 3; i++) indicator.append(doc.createElement('span'));
  }

  return indicator;
}

function mount(el: HTMLElement, options: Options): () => void {
  const doc = el.ownerDocument;
  const fullPage = el === doc.body || el === doc.documentElement;
  const overlay = doc.createElement('div');
  overlay.className = [
    'frost',
    fullPage && 'frost--page',
    'frost--' + (options.size ?? 'medium'),
    options.className,
  ].filter(Boolean).join(' ');
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-label', options.label ?? (options.text || 'Loading'));

  const custom = options.render?.(el);
  if (typeof custom === 'string') overlay.innerHTML = custom;
  else if (custom) overlay.append(custom);
  else {
    const theme = options.theme ?? 'material-circular';
    const indicator = createIndicator(doc, theme);
    const status = doc.createElement('span');
    status.className = 'frost__status';
    if (theme === 'material-linear') overlay.append(indicator);
    else status.append(indicator);
    if (options.text) {
      const text = doc.createElement('span');
      text.textContent = options.text;
      status.append(text);
    }
    if (status.hasChildNodes()) overlay.append(status);
  }

  const root = el.getRootNode() as Document | ShadowRoot;
  const styleHost = 'host' in root ? root : doc.head;
  if (options.injectStyles !== false && !styles.has(styleHost)) {
    const style = doc.createElement('style');
    if (options.nonce !== undefined) style.nonce = options.nonce;
    style.textContent = css;
    styleHost.append(style);
    styles.add(styleHost);
  }
  const restore: (() => void)[] = [];
  const hadStyle = el.hasAttribute('style');
  function setStyle(name: string, value: string) {
    const old = el.style.getPropertyValue(name);
    const priority = el.style.getPropertyPriority(name);
    restore.unshift(() => {
      if (old) el.style.setProperty(name, old, priority);
      else el.style.removeProperty(name);
    });
    el.style.setProperty(name, value);
  }
  if (!fullPage) {
    const position = doc.defaultView?.getComputedStyle(el).position;
    if (!position || position === 'static') setStyle('position', 'relative');
    if (options.minHeight !== undefined) {
      const value = options.minHeight;
      setStyle('min-height', typeof value === 'number' ? value + 'px' : value);
    }
  }
  const focused = root.activeElement;
  const busy = el.getAttribute('aria-busy');
  el.setAttribute('aria-busy', 'true');

  const inert = new Map<Element, string | null>();
  const block = (child: Element) => {
    if (child === overlay || inert.has(child)) return;
    inert.set(child, child.getAttribute('inert'));
    child.setAttribute('inert', '');
  };
  for (const child of el.children) block(child);
  const observer = new doc.defaultView!.MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.removedNodes) {
        const child = node as Element;
        if (child.parentNode !== el && inert.has(child)) restoreInert(child);
      }
      for (const node of record.addedNodes) {
        if (node.nodeType === 1 && node.parentNode === el) block(node as Element);
      }
    }
  });
  function restoreInert(child: Element) {
    const original = inert.get(child);
    if (original == null) child.removeAttribute('inert');
    else child.setAttribute('inert', original);
    inert.delete(child);
  }
  observer.observe(el, { childList: true });
  el.append(overlay);
  // A scrolled target moves its absolutely positioned children; keep the overlay on the visible area.
  const place = () => {
    const { scrollTop: top, scrollLeft: left } = el;
    overlay.style.inset = top || left ? `${top}px ${-left}px ${-top}px ${left}px` : '';
  };
  if (!fullPage) {
    place();
    el.addEventListener('scroll', place, { passive: true });
    if (options.minHeight === undefined && overlay.lastElementChild) {
      const last = overlay.lastElementChild.getBoundingClientRect();
      const first = custom ? overlay.firstElementChild!.getBoundingClientRect() : last;
      const needed = Math.ceil(last.bottom - first.top) + 16;
      if (needed > 16 && needed > el.clientHeight) setStyle('min-height', needed + 'px');
    }
  }
  if (!fullPage && options.scrollIntoView && !visible(el)) {
    scrollToMask(el);
  }
  return () => {
    observer.disconnect();
    el.removeEventListener('scroll', place);
    overlay.remove();
    for (const child of inert.keys()) restoreInert(child);
    if (busy === null) el.removeAttribute('aria-busy');
    else el.setAttribute('aria-busy', busy);
    // Restore through the CSSOM: writing the style attribute is blocked by a strict CSP.
    for (const fn of restore) fn();
    if (!hadStyle && !el.style.length) el.removeAttribute('style');
    const current = root.activeElement;
    if (focused instanceof doc.defaultView!.HTMLElement && focused !== el && el.contains(focused)
      && (!current || current === doc.body)) {
      focused.focus({ preventScroll: true });
    }
  };
}

function clearElement(el: HTMLElement, state: State): void {
  if (active.get(el) !== state) return;
  active.delete(el);
  clearTimeout(state.delay);
  clearTimeout(state.removal);
  for (const ticket of state.tickets) clearTimeout(ticket.timer);
  state.cleanup?.();
}

function release(el: HTMLElement, state: State, ticket: Ticket): void {
  if (active.get(el) !== state || !state.tickets.delete(ticket)) return;
  clearTimeout(ticket.timer);
  if (state.tickets.size) return;
  const remaining = state.shownAt === undefined
    ? 0
    : (state.options.minDuration ?? 0) - (Date.now() - state.shownAt);
  if (remaining > 0) state.removal = setTimeout(() => clearElement(el, state), remaining);
  else clearElement(el, state);
}

export function show(target: Target, options?: Options): () => void {
  const el = resolveTarget(target);
  if (!el) return noop;
  const opts = { ...defaults, ...options };
  let state = active.get(el);
  const first = !state;
  state ??= { tickets: new Set(), options: opts };
  active.set(el, state);
  clearTimeout(state.removal);
  const ticket: Ticket = {};
  state.tickets.add(ticket);
  const entry = state;
  const done = () => release(el, entry, ticket);
  if (opts.timeout && opts.timeout > 0) ticket.timer = setTimeout(done, opts.timeout);
  if (first) {
    const start = () => {
      if (active.get(el) !== entry) return;
      try {
        entry.cleanup = mount(el, opts);
      } catch (error) {
        clearElement(el, entry);
        throw error;
      }
      entry.shownAt = Date.now();
    };
    if (opts.delay && opts.delay > 0) entry.delay = setTimeout(start, opts.delay);
    else start();
  }
  return done;
}

export function hide(target: Target): void {
  const el = resolveTarget(target);
  const state = el && active.get(el);
  const ticket = state?.tickets.values().next().value;
  if (el && state && ticket) release(el, state, ticket);
}

export function clear(target: Target): void {
  const el = resolveTarget(target);
  const state = el && active.get(el);
  if (el && state) clearElement(el, state);
}

export function mask<P extends PromiseLike<unknown>>(target: Target, promise: P, options?: Options): P {
  const done = show(target, options);
  void promise.then(done, done);
  return promise;
}
