import { createElement, useEffect, useRef, type ComponentPropsWithoutRef, type ReactElement } from 'react';
import { show, type Options } from './core';
import type { Target } from './target';

export function useLoadMask(target: Target, loading: boolean, options?: Options): void {
  useEffect(() => {
    if (loading) return show(target, options);
  }, [target, loading, options]);
}

export interface LoadMaskProps extends ComponentPropsWithoutRef<'div'> {
  loading: boolean;
  options?: Options;
}

export function LoadMask({ loading, options, ...props }: LoadMaskProps): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useLoadMask(ref, loading, options);
  return createElement('div', { ...props, ref });
}
