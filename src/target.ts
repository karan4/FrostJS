export type Target =
  | HTMLElement
  | Document
  | string
  | null
  | undefined
  | { readonly nativeElement: Target }
  | { readonly current: Target }
  | { readonly value: Target }
  | { readonly $el: Target };

export function resolveTarget(target: Target): HTMLElement | undefined {
  if (typeof document === 'undefined') return;
  if (target === null || target === document || target === 'body') {
    return document.body ?? undefined;
  }
  const seen = new Set<object>();
  while (target != null) {
    if (typeof target === 'string') {
      try {
        if (target.startsWith('xpath:')) {
          target = document.evaluate(target.slice(6), document, null, 9, null)
            .singleNodeValue as HTMLElement | null;
        } else {
          target = document.querySelector<HTMLElement>(target);
        }
      } catch {
        return;
      }
      continue;
    }
    if (typeof target !== 'object' || seen.has(target)) return;
    if ('nodeType' in target) {
      if (target.nodeType === 9) return (target as Document).body ?? undefined;
      const el = target as HTMLElement;
      const HTML = el.ownerDocument?.defaultView?.HTMLElement;
      if (HTML && el instanceof HTML) return el;
      return;
    }
    seen.add(target);
    if ('nativeElement' in target) target = target.nativeElement;
    else if ('current' in target) target = target.current;
    else if ('$el' in target) target = target.$el;
    else if ('value' in target) target = target.value;
    else return;
  }
}
