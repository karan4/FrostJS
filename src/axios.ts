import { showRequest, type RequestMask } from './network';

type Interceptors<T> = {
  use(fulfilled: (value: T) => T): number;
  eject(id: number): void;
};

export function installAxios<C extends { adapter?: unknown }>(
  client: { interceptors: { request: Interceptors<C> } },
  getAdapter: (adapter: C['adapter'], config: C) => (config: C) => PromiseLike<unknown>,
): () => void {
  const request = client.interceptors.request.use((config) => {
    if (!('frost' in config || 'loadmask' in config)) return config;
    const metadata = config as C & { frost?: RequestMask; loadmask?: RequestMask };
    const target = 'frost' in metadata ? metadata.frost : metadata.loadmask;
    delete metadata.frost;
    delete metadata.loadmask;
    const selected = config.adapter;
    config.adapter = (dispatchConfig: C) => {
      const adapter = getAdapter(selected, dispatchConfig);
      const done = showRequest(target);
      try {
        return Promise.resolve(adapter(dispatchConfig)).finally(done);
      } catch (error) {
        done();
        throw error;
      }
    };
    return config;
  });
  return () => client.interceptors.request.eject(request);
}
