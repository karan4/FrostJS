import { show, type Options } from './core';
import type { Target } from './target';

export type RequestMask = Target | (Options & { target: Target });

declare global {
  interface RequestInit {
    frost?: RequestMask;
    loadmask?: RequestMask;
  }

  interface XMLHttpRequest {
    frost?: RequestMask;
    loadmask?: RequestMask;
  }
}

export function showRequest(value: RequestMask): () => void {
  if (value && typeof value === 'object' && 'target' in value) {
    const { target, ...options } = value;
    return show(target, options);
  }
  return show(value);
}

export function installFetch(host: Pick<typeof globalThis, 'fetch'> = globalThis): () => void {
  const original = host.fetch;
  let installed = true;
  const wrapped: typeof fetch = function (this: unknown, input, init) {
    if (!installed || !init || !('frost' in init || 'loadmask' in init)) {
      return original.call(this, input, init);
    }
    const { frost, loadmask, ...clean } = init;
    const done = showRequest('frost' in init ? frost : loadmask);
    try {
      return original.call(this, input, clean).finally(done);
    } catch (error) {
      done();
      throw error;
    }
  };
  host.fetch = wrapped;
  return () => {
    installed = false;
    if (host.fetch === wrapped) host.fetch = original;
  };
}

export function installXHR(XHR: typeof XMLHttpRequest = globalThis.XMLHttpRequest): () => void {
  const proto = XHR.prototype;
  const original = proto.send;
  const events = ['load', 'error', 'abort', 'timeout', 'loadend'] as const;
  let installed = true;
  const wrapped: XMLHttpRequest['send'] = function (this: XMLHttpRequest, body) {
    if (!installed || !('frost' in this || 'loadmask' in this)) return original.call(this, body);
    const done = showRequest('frost' in this ? this.frost : this.loadmask);
    const finish = () => {
      for (const type of events) this.removeEventListener(type, finish);
      done();
    };
    for (const type of events) this.addEventListener(type, finish);
    try {
      original.call(this, body);
    } catch (error) {
      finish();
      throw error;
    }
  };
  proto.send = wrapped;
  return () => {
    installed = false;
    if (proto.send === wrapped) proto.send = original;
  };
}
