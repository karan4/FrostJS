import { createElement, useEffect, useRef, type ComponentPropsWithoutRef, type ReactElement } from 'react';
import { show, type Options } from './core';
import type { Target } from './target';

export function useFrost(target: Target, loading: boolean, options?: Options): void {
  // Read options through a ref so an inline options object does not remount the mask on every render.
  const latest = useRef(options);
  latest.current = options;
  useEffect(() => {
    if (loading) return show(target, latest.current);
  }, [target, loading]);
}

export interface FrostProps extends ComponentPropsWithoutRef<'div'> {
  loading: boolean;
  options?: Options;
}

export function Frost({ loading, options, ...props }: FrostProps): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useFrost(ref, loading, options);
  return createElement('div', { ...props, ref });
}
