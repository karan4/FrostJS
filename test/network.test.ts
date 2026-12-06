import '@angular/compiler';
import { HttpContext, HttpRequest } from '@angular/common/http';
import { NEVER, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clear, installAxios, installFetch, installXHR } from '../src';
import { FROST, frostInterceptor } from '../src/angular';

let panel: HTMLDivElement;
const busy = () => panel.querySelector('.frost') !== null;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { resolve, reject, promise };
}

beforeEach(() => {
  panel = document.body.appendChild(document.createElement('div'));
});

afterEach(() => {
  clear(panel);
  panel.remove();
});

it('fetch strips metadata without mutating input, handles concurrency and rejection', async () => {
  const wait = deferred<Response>();
  const abort = deferred<Response>();
  const original = vi.fn<typeof fetch>()
    .mockReturnValueOnce(wait.promise)
    .mockReturnValueOnce(abort.promise);
  const host = { fetch: original };
  const uninstall = installFetch(host);
  const init = { method: 'POST', frost: { target: panel, theme: 'bar' as const } };
  const left = host.fetch('/left', init);
  expect(panel.querySelector('.frost__indicator--bar')).not.toBeNull();
  const right = host.fetch('/right', { frost: panel });
  expect(busy()).toBe(true);
  expect(original.mock.calls).toEqual([['/left', { method: 'POST' }], ['/right', {}]]);
  expect(init.frost.target).toBe(panel);
  wait.resolve(new Response('', { status: 500 }));
  expect((await left).status).toBe(500);
  expect(busy()).toBe(true);
  abort.reject(new DOMException('Canceled', 'AbortError'));
  await expect(right).rejects.toMatchObject({ name: 'AbortError' });
  expect(busy()).toBe(false);
  uninstall();
  expect(host.fetch).toBe(original);
});

it('fetch restores after a synchronous throw', () => {
  const host = { fetch: vi.fn<typeof fetch>(() => { throw new Error('broken'); }) };
  installFetch(host);
  expect(() => host.fetch('/', { frost: panel })).toThrow('broken');
  expect(busy()).toBe(false);
});

it.each(['load', 'error', 'abort', 'timeout', 'loadend'])('XHR finishes on %s exactly once', (type) => {
  const fakeSend = vi.fn();
  class NativeShape extends EventTarget {
    declare frost?: HTMLElement;
    send(body?: unknown) { fakeSend(body); }
  }
  const original = NativeShape.prototype.send;
  const uninstall = installXHR(NativeShape as unknown as typeof XMLHttpRequest);
  const left = new NativeShape();
  const right = new NativeShape();
  left.frost = panel;
  right.frost = panel;
  left.send('payload');
  right.send();
  expect(busy()).toBe(true);
  expect(fakeSend).toHaveBeenNthCalledWith(1, 'payload');
  left.dispatchEvent(new Event(type));
  left.dispatchEvent(new Event('loadend'));
  expect(busy()).toBe(true);
  right.dispatchEvent(new Event(type));
  expect(busy()).toBe(false);
  fakeSend.mockImplementationOnce(() => { throw new Error('not opened'); });
  expect(() => left.send()).toThrow('not opened');
  expect(busy()).toBe(false);
  uninstall();
  expect(NativeShape.prototype.send).toBe(original);
});

it('Axios strips metadata and releases on an adapter rejection without a config', async () => {
  type Config = { adapter: (config: Config) => Promise<unknown>; frost?: HTMLElement };
  const use = vi.fn<(fn: (config: Config) => Config) => number>(() => 4);
  const eject = vi.fn();
  const uninstall = installAxios({ interceptors: { request: { use, eject } } }, (adapter) => adapter);
  const result = deferred<unknown>();
  const original = vi.fn(() => result.promise);
  const config = use.mock.calls[0][0]({ adapter: original, frost: panel });
  expect(config).not.toHaveProperty('frost');
  expect(busy()).toBe(false);
  const operation = config.adapter(config);
  expect(original).toHaveBeenCalledWith(config);
  expect(busy()).toBe(true);
  result.reject(new Error('no config'));
  await expect(operation).rejects.toThrow('no config');
  expect(busy()).toBe(false);
  uninstall();
  expect(eject).toHaveBeenCalledWith(4);
});

it('Angular uses local context and releases on unsubscribe or error', () => {
  const request = new HttpRequest('GET', '/data', {
    context: new HttpContext().set(FROST, panel),
  });
  const next = vi.fn(() => NEVER);
  const subscribed = frostInterceptor(request, next).subscribe();
  expect(next).toHaveBeenCalledWith(request);
  expect(request.params.has('frost')).toBe(false);
  expect(busy()).toBe(true);
  subscribed.unsubscribe();
  expect(busy()).toBe(false);
  const events = new Subject<never>();
  const onError = vi.fn();
  frostInterceptor(request, () => events).subscribe({ error: onError });
  expect(busy()).toBe(true);
  events.error(new Error('request failed'));
  expect(onError).toHaveBeenCalledOnce();
  expect(busy()).toBe(false);
  frostInterceptor(request, () => throwError(() => new Error('failed')))
    .subscribe({ error: onError });
  expect(busy()).toBe(false);
});
