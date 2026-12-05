import { createElement, useEffect, useRef, type ComponentPropsWithoutRef, type ReactElement } from 'react';
import { show, type Options } from './core';
import type { Target } from './target';

export function useFrost(target: Target, loading: boolean, options?: Options): void {
  useEffect(() => {
    if (loading) return show(target, options);
  }, [target, loading, options]);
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

export { Frost as LoadMask, useFrost as useLoadMask, type FrostProps as LoadMaskProps };
