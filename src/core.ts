import css from './loadmask.css?inline';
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
  injectCss?: boolean;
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
const styles = new WeakSet<Document>();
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

function createIndicator(doc: Document, theme: Theme): HTMLElement {
  const indicator = doc.createElement('span');
  indicator.className = 'loadmask__indicator loadmask__indicator--' + theme;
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
    'loadmask',
    fullPage && 'loadmask--page',
    'loadmask--' + (options.size ?? 'medium'),
    options.className,
  ].filter(Boolean).join(' ');
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-label', options.label ?? (options.text || 'Loading'));

  const custom = options.render?.(el);
  if (typeof custom === 'string') overlay.innerHTML = custom;
  else if (custom) overlay.append(custom);
  else {
    overlay.append(createIndicator(doc, options.theme ?? 'material-circular'));
    if (options.text) {
      const text = doc.createElement('span');
      text.textContent = options.text;
      overlay.append(text);
    }
  }

  if ((options.injectStyles ?? options.injectCss) !== false && !styles.has(doc)) {
    const style = doc.createElement('style');
    if (options.nonce !== undefined) style.nonce = options.nonce;
    style.textContent = css;
    doc.head.append(style);
    styles.add(doc);
  }
  const restore: (() => void)[] = [];
  const originalStyle = el.getAttribute('style');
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
  const maskedStyle = el.getAttribute('style');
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
  if (!fullPage && options.scrollIntoView && !visible(el)) {
    el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  return () => {
    observer.disconnect();
    overlay.remove();
    for (const child of inert.keys()) restoreInert(child);
    if (busy === null) el.removeAttribute('aria-busy');
    else el.setAttribute('aria-busy', busy);
    if (restore.length && el.getAttribute('style') === maskedStyle) {
      if (originalStyle === null) el.removeAttribute('style');
      else el.setAttribute('style', originalStyle);
    } else {
      for (const fn of restore) fn();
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
