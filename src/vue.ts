import type { Directive } from 'vue';
import { show, type Options } from './core';

type Binding = boolean | (Options & { loading: boolean });
const releases = new WeakMap<HTMLElement, () => void>();

function sync(el: HTMLElement, value: Binding): void {
  const loading = typeof value === 'object' ? value.loading : value;
  const done = releases.get(el);
  if (loading && !done) {
    releases.set(el, show(el, typeof value === 'object' ? value : undefined));
  } else if (!loading && done) {
    releases.delete(el);
    done();
  }
}

export const vFrost: Directive<HTMLElement, Binding> = {
  mounted: (el, { value }) => sync(el, value),
  updated: (el, { value }) => sync(el, value),
  beforeUnmount: (el) => sync(el, false),
};

export { vFrost as vLoadmask };
